name: Daily ChatGPT Ads Feed

on:
  schedule:
    - cron: "0 9 * * *" # 9am UTC daily
  workflow_dispatch: {}

jobs:
  generate-and-upload:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Generate feed
        env:
          SHOPIFY_SHOP: ${{ secrets.SHOPIFY_SHOP }}
          SHOPIFY_CLIENT_ID: ${{ secrets.SHOPIFY_CLIENT_ID }}
          SHOPIFY_CLIENT_SECRET: ${{ secrets.SHOPIFY_CLIENT_SECRET }}
          OUT_PATH: /tmp/mellow-chatgpt-ads-feed.csv
        run: node scripts/generate-feed.mjs

      - name: Upload to Shopify Files
        env:
          SHOPIFY_SHOP: ${{ secrets.SHOPIFY_SHOP }}
          SHOPIFY_CLIENT_ID: ${{ secrets.SHOPIFY_CLIENT_ID }}
          SHOPIFY_CLIENT_SECRET: ${{ secrets.SHOPIFY_CLIENT_SECRET }}
          SHOPIFY_FEED_FILE_ID: ${{ secrets.SHOPIFY_FEED_FILE_ID }}
          OUT_PATH: /tmp/mellow-chatgpt-ads-feed.csv
        run: node scripts/upload-to-shopify.mjs

      - name: Upload artifact (backup)
        uses: actions/upload-artifact@v4
        with:
          name: mellow-chatgpt-ads-feed
          path: /tmp/mellow-chatgpt-ads-feed.csv
          retention-days: 7
