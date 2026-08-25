// Generates the ChatGPT ads product feed CSV from Shopify.
// Filter: status:active AND product_type in ("Main Product", "Bundle - Website")
// Field mapping was reverse-engineered from mellow-chatgpt-ads-feed.csv against live Shopify data on 2026-08-25.

import fs from "node:fs";

const SHOP = process.env.SHOPIFY_SHOP; // just the subdomain, e.g. mellow-sleep (no .myshopify.com)
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const API_VERSION = "2025-10";
const STOREFRONT_BASE = "https://mellowsleep.com";

let cachedToken = null;
let tokenExpiresAt = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;
  const res = await fetch(`https://${SHOP}.myshopify.com/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  const { access_token, expires_in } = await res.json();
  cachedToken = access_token;
  tokenExpiresAt = Date.now() + expires_in * 1000;
  return cachedToken;
}

const COLUMNS = [
  "item_id", "title", "description", "url", "brand", "image_url",
  "additional_image_urls", "price", "sale_price", "availability", "gtin",
  "mpn", "condition", "product_category", "material", "group_id",
  "listing_has_variations", "variant_dict", "item_group_title", "color",
  "size", "shipping", "accepts_returns", "return_deadline_in_days",
  "accepts_exchanges", "review_count", "star_rating", "seller_name",
  "seller_url", "return_policy", "target_countries", "store_country",
  "is_eligible_search", "is_eligible_checkout", "is_ads_eligible",
];

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function csvEscape(value) {
  const v = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

async function shopifyGraphQL(query, variables = {}) {
  const token = await getAccessToken();
  const res = await fetch(`https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": token,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) {
    throw new Error(`Shopify GraphQL error: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

const PRODUCTS_QUERY = `
query Products($cursor: String) {
  products(first: 50, after: $cursor, query: "status:active AND (product_type:'Main Product' OR product_type:'Bundle - Website')") {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      handle
      options { name position values }
      shortDescription: metafield(namespace: "custom", key: "short_description") { value }
      images(first: 20) { nodes { url } }
      variants(first: 100) {
        nodes {
          sku
          price
          availableForSale
          selectedOptions { name value }
          image { url }
        }
      }
    }
  }
}`;

async function fetchAllProducts() {
  const products = [];
  let cursor = null;
  for (;;) {
    const data = await shopifyGraphQL(PRODUCTS_QUERY, { cursor });
    products.push(...data.products.nodes);
    if (!data.products.pageInfo.hasNextPage) break;
    cursor = data.products.pageInfo.endCursor;
  }
  return products;
}

function findOptionValue(options, selectedOptions, wantedNames) {
  const opt = options.find((o) => wantedNames.includes(o.name.toLowerCase()));
  if (!opt) return "";
  const sel = selectedOptions.find((s) => s.name === opt.name);
  return sel ? sel.value : "";
}

function buildRows(product) {
  const productId = product.id.split("/").pop();
  const options = product.options.filter((o) => o.name !== "Title");
  const variants = product.variants.nodes;
  const hasVariations = variants.length > 1;
  const productImages = product.images.nodes.map((n) => n.url);
  const description = product.shortDescription?.value ?? "";
  const url = `${STOREFRONT_BASE}/products/${product.handle}`;

  return variants.map((variant) => {
    const optionSlugParts = options.map((o) => {
      const sel = variant.selectedOptions.find((s) => s.name === o.name);
      return slugify(sel ? sel.value : "");
    });

    const itemId = hasVariations ? `${productId}-${optionSlugParts.join("-")}` : productId;

    const variantLabel = options
      .map((o) => variant.selectedOptions.find((s) => s.name === o.name)?.value)
      .filter(Boolean)
      .join(" / ");
    const title = hasVariations ? `${product.title} - ${variantLabel}` : product.title;

    const primaryImage = variant.image?.url || productImages[0] || "";
    const additionalImages = productImages.filter((img) => img !== primaryImage);

    let variantDict = "";
    if (hasVariations) {
      const dict = {};
      options.forEach((o, i) => {
        const sel = variant.selectedOptions.find((s) => s.name === o.name);
        if (sel) dict[`option${i + 1}`] = sel.value;
      });
      variantDict = JSON.stringify(dict);
    }

    const color = hasVariations ? findOptionValue(options, variant.selectedOptions, ["color", "colour"]) : "";
    const size = hasVariations ? findOptionValue(options, variant.selectedOptions, ["size"]) : "";

    return {
      item_id: itemId,
      title,
      description,
      url,
      brand: "Mellow",
      image_url: primaryImage,
      additional_image_urls: additionalImages.join(","),
      price: variant.price ? `${variant.price} USD` : "",
      sale_price: "",
      availability: variant.availableForSale ? "in_stock" : "out_of_stock",
      gtin: "",
      mpn: "",
      condition: "new",
      product_category: "",
      material: "",
      group_id: productId,
      listing_has_variations: hasVariations ? "true" : "false",
      variant_dict: variantDict,
      item_group_title: product.title,
      color,
      size,
      shipping: "",
      accepts_returns: "",
      return_deadline_in_days: "",
      accepts_exchanges: "",
      review_count: "",
      star_rating: "",
      seller_name: "Mellow",
      seller_url: `${STOREFRONT_BASE}/`,
      return_policy: "",
      target_countries: "US",
      store_country: "US",
      is_eligible_search: "false",
      is_eligible_checkout: "false",
      is_ads_eligible: "true",
    };
  });
}

async function main() {
  if (!SHOP || !CLIENT_ID || !CLIENT_SECRET) {
    throw new Error("Missing SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, or SHOPIFY_CLIENT_SECRET env vars");
  }
  const products = await fetchAllProducts();
  const rows = products.flatMap(buildRows);

  const lines = [COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(COLUMNS.map((c) => csvEscape(row[c])).join(","));
  }

  const outPath = process.env.OUT_PATH || "/tmp/mellow-chatgpt-ads-feed.csv";
  fs.writeFileSync(outPath, lines.join("\r\n") + "\r\n");
  console.log(`Wrote ${rows.length} rows from ${products.length} products to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
