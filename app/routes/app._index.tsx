import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useFetcher, useLoaderData } from "@remix-run/react";
import {
  Badge,
  BlockStack,
  Card,
  InlineGrid,
  Layout,
  Page,
  Select,
  Text,
} from "@shopify/polaris";
import { TitleBar } from "@shopify/app-bridge-react";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { getSettings } from "../services/confirmation";
import { TEMPLATES, renderPreview, type Language } from "../services/templates";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const settings = await getSettings(shopDomain);

  const grouped = await prisma.confirmation.groupBy({
    by: ["status"],
    where: { shopDomain },
    _count: { _all: true },
  });
  const counts: Record<string, number> = Object.fromEntries(
    grouped.map((g) => [g.status, g._count._all]),
  );

  return json({ settings, counts, templates: TEMPLATES });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  await prisma.shopSettings.update({
    where: { shopDomain: session.shop },
    data: {
      templateKey: String(form.get("templateKey")),
      language: String(form.get("language")),
    },
  });
  return json({ ok: true });
};

export default function Dashboard() {
  const { settings, counts, templates } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();

  // Optimistic view of the picker while the change is saving.
  const templateKey =
    (fetcher.formData?.get("templateKey") as string) ?? settings.templateKey;
  const language = ((fetcher.formData?.get("language") as string) ??
    settings.language) as Language;

  const save = (next: { templateKey?: string; language?: string }) =>
    fetcher.submit({ templateKey, language, ...next }, { method: "post" });

  const preview = renderPreview(templateKey, language, {
    customerName: "Ali",
    productName: "Blue Hoodie",
    orderName: "#1001",
  });

  const stat = (label: string, key: string, tone?: "success" | "critical") => (
    <Card>
      <BlockStack gap="100">
        <Text as="span" variant="bodySm" tone="subdued">
          {label}
        </Text>
        <Text as="span" variant="headingLg">
          {String(counts[key] ?? 0)}
        </Text>
        {tone ? <Badge tone={tone}>{label}</Badge> : null}
      </BlockStack>
    </Card>
  );

  return (
    <Page>
      <TitleBar title="WhatsApp Order Confirmation" />
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                Status
              </Text>
              <Badge tone={settings.enabled ? "success" : "critical"}>
                {settings.enabled ? "Active — confirming COD orders" : "Disabled"}
              </Badge>
              <Text as="p" tone="subdued" variant="bodySm">
                Sending from the shared number pool. No setup required.
              </Text>
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <InlineGrid columns={{ xs: 2, md: 4 }} gap="300">
            {stat("Sent", "SENT")}
            {stat("Confirmed", "CONFIRMED", "success")}
            {stat("Cancelled", "CANCELLED", "critical")}
            {stat("No response", "NO_RESPONSE")}
          </InlineGrid>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">
                Message
              </Text>
              <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
                <Select
                  label="Template"
                  options={templates.map((t) => ({ label: t.label, value: t.key }))}
                  value={templateKey}
                  onChange={(v) => save({ templateKey: v })}
                />
                <Select
                  label="Language"
                  options={[
                    { label: "English", value: "en" },
                    { label: "Urdu", value: "ur" },
                  ]}
                  value={language}
                  onChange={(v) => save({ language: v })}
                />
              </InlineGrid>

              <Card background="bg-surface-secondary">
                <BlockStack gap="200">
                  <Text as="span" variant="bodySm" tone="subdued">
                    Preview
                  </Text>
                  <Text as="p">{preview}</Text>
                  <Text as="span" variant="bodySm" tone="subdued">
                    [ Confirm ]　[ Cancel ]
                  </Text>
                </BlockStack>
              </Card>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
