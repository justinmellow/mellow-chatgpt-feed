# Mellow ChatGPT Ads Feed

Regenerates `mellow-chatgpt-ads-feed.csv` daily from Shopify and republishes it to
the same Shopify Files URL.

## Field mapping (reverse-engineered from your sample export, verified against live data)

- Source: products with `status:active` and `product_type` = `Main Product` or `Bundle - Website`
- `item_id` / `group_id`: numeric Shopify product ID, `item_id` gets `-color-size` suffix for multi-variant products
- `description`: `custom.short_description` metafield
- `image_url`: variant's assigned image, falls back to product's first image
- `additional_image_urls`: remaining product images
- `price`: variant price (not compare-at). `sale_price` unused, matches your source file
- `color` / `size`: pulled from whichever option is literally named Color/Colour or Size
- `availability`: `in_stock` / `out_of_stock` from `availableForSale` (your sample was all in_stock so this is untested against a real out-of-stock variant, worth spot-checking after first run)
- Everything else (`seller_name`, `target_countries`, `is_ads_eligible`, etc.) is hardcoded to match your sample, since those aren't per-product Shopify data

## One-time setup

Legacy custom apps (Settings > Apps > Develop apps) can no longer be created as of Jan 1 2026,
so this uses a Dev Dashboard app with the client credentials grant instead. No token ever
appears in the admin UI, the script requests a fresh 24h token from Shopify each run.

1. **Create the app**: [dev.shopify.com/dashboard](https://dev.shopify.com/dashboard) > your
   org > Apps > Create app. Name it "ChatGPT Feed" or similar.
2. **Set scopes**: on the app's version, add `read_products` and `write_files`.
3. **Install it on mellow**: from the app's overview, install on your `mellow` store. The
   store must be in the same Dev Dashboard org as the app (it will be, since it's your store).
4. **Get credentials**: app > Settings > copy **Client ID** and **Client secret**.
5. **Add GitHub repo secrets**: `SHOPIFY_SHOP` (just the subdomain, e.g. `3ed0wp-fx`, no
   `.myshopify.com`), `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`.
6. **First run**: trigger the workflow manually (Actions tab > Daily ChatGPT Ads Feed > Run workflow).
   It'll create a new Shopify File and print its GID + CDN URL in the logs.
7. **Add the file GID** as a fourth secret, `SHOPIFY_FEED_FILE_ID`. This makes future runs
   update the same file in place instead of creating a new one each day, so the CDN URL
   stays stable for ChatGPT to poll.
8. Give the printed CDN URL to whoever's setting up the ChatGPT merchant feed.

After that it runs daily at 9am UTC on its own, or on-demand via workflow_dispatch.

## Things worth double-checking before trusting this in production

- Spot check a couple of rows against the current CSV, especially `additional_image_urls`
  ordering, once run against live data.
- Confirm the schedule/timezone (9am UTC) works for when ChatGPT actually polls.
- `product_category` and `material` are left blank since your source file had them blank too.
  If ChatGPT's spec wants these filled, that's a separate metafield-to-taxonomy mapping task.
