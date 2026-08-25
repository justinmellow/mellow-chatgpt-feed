// Uploads the generated CSV to Shopify Files.
// First run: creates a new file, prints its GID and CDN URL. Save the GID as
// the SHOPIFY_FEED_FILE_ID secret so future runs update the same file (same URL).

import fs from "node:fs";

const STORE = process.env.SHOPIFY_STORE_DOMAIN;
const TOKEN = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
const API_VERSION = "2025-10";
const FILE_ID = process.env.SHOPIFY_FEED_FILE_ID || "";
const FILE_PATH = process.env.OUT_PATH || "/tmp/mellow-chatgpt-ads-feed.csv";
const FILENAME = "mellow-chatgpt-ads-feed.csv";

async function shopifyGraphQL(query, variables = {}) {
  const res = await fetch(`https://${STORE}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(`GraphQL error: ${JSON.stringify(json.errors)}`);
  return json.data;
}

async function stagedUpload(fileSize) {
  const data = await shopifyGraphQL(
    `mutation($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets { url resourceUrl parameters { name value } }
        userErrors { field message }
      }
    }`,
    {
      input: [
        {
          filename: FILENAME,
          mimeType: "text/csv",
          resource: "FILE",
          fileSize: String(fileSize),
        },
      ],
    }
  );
  if (data.stagedUploadsCreate.userErrors.length) {
    throw new Error(JSON.stringify(data.stagedUploadsCreate.userErrors));
  }
  return data.stagedUploadsCreate.stagedTargets[0];
}

async function putFile(target, buffer) {
  const form = new FormData();
  for (const p of target.parameters) form.append(p.name, p.value);
  form.append("file", new Blob([buffer], { type: "text/csv" }), FILENAME);
  const res = await fetch(target.url, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Upload to staged target failed: ${res.status} ${await res.text()}`);
}

async function createFile(resourceUrl) {
  const data = await shopifyGraphQL(
    `mutation($files: [FileCreateInput!]!) {
      fileCreate(files: $files) {
        files { id ... on GenericFile { url } }
        userErrors { field message }
      }
    }`,
    { files: [{ originalSource: resourceUrl, contentType: "FILE" }] }
  );
  if (data.fileCreate.userErrors.length) throw new Error(JSON.stringify(data.fileCreate.userErrors));
  return data.fileCreate.files[0];
}

async function updateFile(id, resourceUrl) {
  const data = await shopifyGraphQL(
    `mutation($files: [FileUpdateInput!]!) {
      fileUpdate(files: $files) {
        files { id ... on GenericFile { url } }
        userErrors { field message }
      }
    }`,
    { files: [{ id, originalSource: resourceUrl }] }
  );
  if (data.fileUpdate.userErrors.length) throw new Error(JSON.stringify(data.fileUpdate.userErrors));
  return data.fileUpdate.files[0];
}

async function pollForUrl(id) {
  // Shopify processes files async; URL can be null for a moment after create/update.
  for (let i = 0; i < 10; i++) {
    const data = await shopifyGraphQL(
      `query($id: ID!) { node(id: $id) { ... on GenericFile { url fileStatus } } }`,
      { id }
    );
    const node = data.node;
    if (node?.url) return node.url;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

async function main() {
  if (!STORE || !TOKEN) throw new Error("Missing SHOPIFY_STORE_DOMAIN or SHOPIFY_ADMIN_ACCESS_TOKEN");
  const buffer = fs.readFileSync(FILE_PATH);
  const target = await stagedUpload(buffer.length);
  await putFile(target, buffer);

  const file = FILE_ID ? await updateFile(FILE_ID, target.resourceUrl) : await createFile(target.resourceUrl);
  const url = file.url || (await pollForUrl(file.id));

  console.log("File GID:", file.id);
  console.log("File URL:", url);
  if (!FILE_ID) {
    console.log("\nFirst run: save the File GID above as the SHOPIFY_FEED_FILE_ID secret so future runs reuse this file/URL.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
