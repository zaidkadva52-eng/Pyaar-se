/* Pyaar Se Bunaa storefront logic
   Vanilla JS. No build step. Works on any static host. */

(function () {
  "use strict";

  const SITE = window.SITE || {};
  const PRODUCTS = window.PRODUCTS || [];
  const CLOUD_CACHE_MS = 2 * 60 * 1000;
  let shopCategory = "All";
  let shopBound = false;

  // Studio admin drafts live in this browser only. They let the owner preview
  // catalogue and WhatsApp changes without touching the public files. Visitors
  // never have these keys, so the live storefront is unaffected.
  (function applyLocalDrafts() {
    try {
      const siteDraft = JSON.parse(localStorage.getItem("psb.site.v1") || "null");
      if (siteDraft && typeof siteDraft === "object" && !Array.isArray(siteDraft)) {
        const basePhone = SITE.phone;
        const basePhoneDisplay = SITE.phoneDisplay;
        Object.assign(SITE, siteDraft);
        const draftPhone = String(SITE.phone || "").replace(/\D/g, "");
        if (draftPhone.length < 10 && String(basePhone || "").replace(/\D/g, "").length >= 10) {
          SITE.phone = basePhone;
          if (!SITE.phoneDisplay) SITE.phoneDisplay = basePhoneDisplay;
        }
      }
      const catalogDraft = JSON.parse(localStorage.getItem("psb.catalog.v1") || "null");
      if (!catalogDraft || typeof catalogDraft !== "object" || Array.isArray(catalogDraft)) return;

      // New drafts hold the whole catalogue, so the owner can add, delete and
      // reorder pieces and preview all of it on this device.
      if (Array.isArray(catalogDraft.products)) {
        const cleaned = catalogDraft.products
          .map((raw) => {
            if (!raw || typeof raw !== "object") return null;
            const images = (Array.isArray(raw.images) ? raw.images : [raw.image])
              .map((src) => String(src || "").trim())
              .filter(Boolean);
            if (!raw.slug || !raw.name || !images.length) return null;
            return {
              ...raw,
              price: Math.max(0, Number(raw.price) || 0),
              makeTime: raw.makeTime || "3-5 days",
              short: raw.short || "",
              description: raw.description || "",
              details: raw.details || "",
              care: raw.care || "",
              colors: Array.isArray(raw.colors) && raw.colors.length ? raw.colors : ["Custom palette"],
              includes: Array.isArray(raw.includes) && raw.includes.length ? raw.includes : ["Care card"],
              image: String(raw.image || images[0]),
              images: images.includes(String(raw.image || "")) ? images : [String(raw.image || images[0]), ...images],
              hidden: Boolean(raw.hidden),
              bestseller: Boolean(raw.bestseller)
            };
          })
          .filter(Boolean);
        PRODUCTS.length = 0;
        cleaned.forEach((product) => PRODUCTS.push(product));
        return;
      }

      // Older drafts stored only per-slug overrides.
      PRODUCTS.forEach((product) => {
        const draft = catalogDraft[product.slug];
        if (!draft || typeof draft !== "object") return;
        if (typeof draft.name === "string" && draft.name) product.name = draft.name;
        if (Number.isFinite(Number(draft.price)) && Number(draft.price) >= 0) {
          product.price = Number(draft.price);
        }
        if (typeof draft.makeTime === "string" && draft.makeTime) product.makeTime = draft.makeTime;
        if (typeof draft.hidden === "boolean") product.hidden = draft.hidden;
      });
    } catch (error) {
      // A corrupt preview draft must never break the storefront.
    }
  })();

  function asHex(value, fallback) {
    const text = String(value || "").trim();
    return /^#[0-9a-f]{3,8}$/i.test(text) ? text : fallback;
  }

  function px(value, fallback) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? Math.max(0, n) : fallback;
  }

  function heroRadius(style, card) {
    if (style === "rounded") return `${card + 8}px`;
    if (style === "pill") return `300px 300px 44px 44px`;
    if (style === "square") return "0px";
    return `180px 180px ${card}px ${card}px`;
  }

  function applyTheme() {
    const theme = SITE.theme || {};
    const root = document.documentElement;
    const colors = {
      ivory: "--ivory",
      paper: "--paper",
      sand: "--sand",
      sandDeep: "--sand-deep",
      ink: "--ink",
      muted: "--muted",
      accent: "--terracotta",
      accentDark: "--terracotta-dark",
      sage: "--sage",
      sageDark: "--sage-dark",
      line: "--line",
      lineSoft: "--line-soft",
      blush: "--blush",
      pistachio: "--pistachio",
      cream: "--cream",
      footerBg: "--footer-bg",
      footerText: "--footer-ink"
    };
    Object.entries(colors).forEach(([key, cssVar]) => {
      if (theme[key]) root.style.setProperty(cssVar, asHex(theme[key], ""));
    });

    const radius = px(theme.radius, 14);
    const card = px(theme.cardRadius, radius + 4);
    root.style.setProperty("--radius", `${radius}px`);
    root.style.setProperty("--card-radius", `${card}px`);
    root.style.setProperty("--hero-radius", heroRadius(theme.heroStyle, card));

    const headingFonts = {
      Fraunces: '"Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif',
      Georgia: 'Georgia, "Times New Roman", serif',
      Palatino: '"Palatino Linotype", Palatino, Georgia, serif',
      System: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    };
    const bodyFonts = {
      Manrope: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      System: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      Georgia: 'Georgia, "Times New Roman", serif'
    };
    root.style.setProperty("--serif", headingFonts[theme.headingFont] || headingFonts.Fraunces);
    root.style.setProperty("--sans", bodyFonts[theme.bodyFont] || bodyFonts.Manrope);

    let custom = document.getElementById("psb-custom-css");
    if (!custom) {
      custom = document.createElement("style");
      custom.id = "psb-custom-css";
      document.head.appendChild(custom);
    }
    custom.textContent = SITE.customCss || "";
  }

  function applyContent() {
    const content = SITE.content || {};
    const city = escapeHTML(SITE.city || "India");
    const year = String(new Date().getFullYear());
    const brand = escapeHTML(SITE.brand || "Pyaar Se Bunaa");
    const fill = (value) =>
      String(value)
        .replaceAll("{city}", city)
        .replaceAll("{year}", year)
        .replaceAll("{brand}", brand);

    $$("[data-site-text]").forEach((el) => {
      const key = el.dataset.siteText;
      if (Object.prototype.hasOwnProperty.call(content, key)) {
        el.textContent = fill(content[key]);
      }
    });
    $$("[data-site-html]").forEach((el) => {
      const key = el.dataset.siteHtml;
      if (Object.prototype.hasOwnProperty.call(content, key)) {
        el.innerHTML = fill(content[key]);
      }
    });
    $$("[data-site-image]").forEach((el) => {
      const key = el.dataset.siteImage;
      const src = content[key];
      if (src) el.setAttribute("src", src);
    });
  }

  function normalizeCloudProducts(rawList) {
    return rawList
      .map((raw) => {
        if (!raw || typeof raw !== "object") return null;
        const images = (Array.isArray(raw.images) ? raw.images : [raw.image])
          .map((src) => String(src || "").trim())
          .filter(Boolean);
        if (!raw.slug || !raw.name || !images.length) return null;
        return {
          ...raw,
          price: Math.max(0, Number(raw.price) || 0),
          makeTime: raw.makeTime || "3-5 days",
          short: raw.short || "",
          description: raw.description || "",
          details: raw.details || "",
          care: raw.care || "",
          colors: Array.isArray(raw.colors) && raw.colors.length ? raw.colors : ["Custom palette"],
          includes: Array.isArray(raw.includes) && raw.includes.length ? raw.includes : ["Care card"],
          image: String(raw.image || images[0]),
          images: images.includes(String(raw.image || "")) ? images : [String(raw.image || images[0]), ...images],
          hidden: Boolean(raw.hidden),
          bestseller: Boolean(raw.bestseller)
        };
      })
      .filter(Boolean);
  }

  function applyCloudPayload(payload, options) {
    if (!payload || typeof payload !== "object") return;
    if (Array.isArray(payload.products) && payload.products.length) {
      const cleaned = normalizeCloudProducts(payload.products);
      if (cleaned.length) {
        PRODUCTS.length = 0;
        cleaned.forEach((product) => PRODUCTS.push(product));
      }
    }
    if (payload.site && typeof payload.site === "object") {
      const next = payload.site;
      const theme = { ...(SITE.theme || {}), ...(next.theme || {}) };
      const content = { ...(SITE.content || {}), ...(next.content || {}) };
      Object.assign(SITE, next);
      SITE.theme = theme;
      SITE.content = content;
    }
    if (!options || options.cache !== false) {
      try {
        sessionStorage.setItem(
          "psb.cloud.cache.v1",
          JSON.stringify({
            at: Date.now(),
            projectId: (SITE.cloud && SITE.cloud.config && SITE.cloud.config.projectId) || "",
            data: payload
          })
        );
      } catch (error) {
        // A full session store must not break the storefront.
      }
    }
  }

  function applyCachedCloud() {
    try {
      const cached = JSON.parse(sessionStorage.getItem("psb.cloud.cache.v1") || "null");
      if (!cached || !cached.data || Date.now() - Number(cached.at || 0) > CLOUD_CACHE_MS) return;
      const project = SITE.cloud && SITE.cloud.config ? SITE.cloud.config.projectId : "";
      if (project && cached.projectId && cached.projectId !== project) return;
      applyCloudPayload(cached.data, { cache: false });
    } catch (error) {
      // Ignore a broken cache and use the published files.
    }
  }

  applyCachedCloud();

  function visibleProducts() {
    return PRODUCTS.filter((product) => !product.hidden);
  }

  const inr = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  });

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function waNumber() {
    return String(SITE.phone || "").replace(/\D/g, "");
  }

  function useWhatsApp() {
    return SITE.orderChannel === "whatsapp";
  }

  // A saved WhatsApp number lets us prefill the whole order message.
  // Without it we fall back to the maker's click-to-chat short link.
  function canPrefill() {
    return waNumber().length >= 10;
  }

  function orderLink(message) {
    if (useWhatsApp()) {
      if (canPrefill()) {
        return `https://wa.me/${waNumber()}?text=${encodeURIComponent(message)}`;
      }
      return SITE.whatsappMessageUrl || SITE.instagramDm || "#";
    }
    return SITE.instagramDm || SITE.instagram || "#";
  }

  function orderHelpText() {
    if (useWhatsApp()) {
      return canPrefill()
        ? "WhatsApp is opening with your order already written. Press send."
        : "Order details copied. Paste them in WhatsApp and press send.";
    }
    return "Order details copied. Paste them in the Instagram DM.";
  }

  function orderHelpNote() {
    if (useWhatsApp()) {
      return canPrefill()
        ? "WhatsApp opens with your order already written. Just press send."
        : "WhatsApp opens with your order copied. Paste it in the chat and press send.";
    }
    return "Instagram opens with your details copied. Paste them in the DM and press send.";
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // fall through to the textarea method
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  }

  let toastTimer;
  function showToast(text) {
    let toast = $("[data-toast]");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("data-toast", "");
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
  }

  function productUrl(product) {
    return `product.html?slug=${encodeURIComponent(product.slug)}`;
  }

  function applySiteConfig() {
    applyTheme();
    applyContent();
    $$("[data-brand]").forEach((el) => (el.textContent = SITE.brand || "Crochet Studio"));
    $$("[data-tagline]").forEach((el) => (el.textContent = SITE.tagline || ""));
    $$("[data-phone-display]").forEach((el) => (el.textContent = SITE.phoneDisplay || ""));
    $$("[data-city]").forEach((el) => (el.textContent = SITE.city || ""));
    $$("[data-hours]").forEach((el) => (el.textContent = SITE.hours || ""));
    $$("[data-response]").forEach((el) => (el.textContent = SITE.responseTime || ""));
    $$("[data-instagram-handle]").forEach((el) => (el.textContent = SITE.instagramHandle || ""));
    $$("[data-instagram]").forEach((el) => {
      el.href = SITE.instagram || "#";
      el.target = "_blank";
      el.rel = "noopener";
    });
    $$("[data-instagram-dm]").forEach((el) => {
      el.href = SITE.instagramDm || SITE.instagram || "#";
      el.target = "_blank";
      el.rel = "noopener";
    });
    $$("[data-whatsapp]").forEach((el) => {
      el.href = useWhatsApp() && canPrefill()
        ? `https://wa.me/${waNumber()}`
        : SITE.whatsappMessageUrl || "#";
      el.target = "_blank";
      el.rel = "noopener";
    });
    $$("[data-free-shipping]").forEach((el) => {
      el.textContent = inr.format(SITE.freeShipping || 999);
    });
    $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
    document.body.dataset.channel = useWhatsApp() ? "whatsapp" : "instagram";
    $$("[data-order-help]").forEach((el) => (el.textContent = orderHelpNote()));

    $$("[data-order]").forEach((link) => {
      const message =
        link.dataset.orderMessage ||
        `Hi ${SITE.brand || "there"}! I'd like to know more about your crochet pieces.`;
      link.href = orderLink(message);
      link.target = "_blank";
      link.rel = "noopener";
    });
  }

  // WhatsApp click-to-chat short links and Instagram DMs cannot carry a
  // prefilled message. Copy the order details before the chat opens so the
  // customer only has to paste and send. With a real WhatsApp number the
  // message is already inside the link, so nothing is copied.
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-order]");
    if (!link) return;
    if (useWhatsApp() && canPrefill()) return;
    const message = link.dataset.orderMessage || "";
    if (!message) return;
    copyText(message).then((ok) => {
      if (ok) showToast(orderHelpText());
    });
  });

  function productCard(product) {
    const badge = product.badge
      ? `<span class="badge ${product.badge === "New" ? "soft" : ""}">${escapeHTML(product.badge)}</span>`
      : "";
    const compare = product.compareAt
      ? ` <small><s>${inr.format(product.compareAt)}</s></small>`
      : "";
    return `
      <article class="product-card reveal">
        <a class="product-media" href="${productUrl(product)}" aria-label="View ${escapeHTML(product.name)}">
          <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)} - handmade crochet" loading="lazy" width="800" height="1000">
          ${badge}
        </a>
        <div class="product-body">
          <div class="product-meta">${escapeHTML(product.category)}</div>
          <h3 class="product-name"><a href="${productUrl(product)}">${escapeHTML(product.name)}</a></h3>
          <p class="product-desc">${escapeHTML(product.short)}</p>
          <div class="product-bottom">
            <div class="price">${inr.format(product.price)}${compare}</div>
            <a class="product-link" href="${productUrl(product)}">View piece <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </article>`;
  }

  function renderProductContainers() {
    $$("[data-products]").forEach((container) => {
      let items = visibleProducts();
      const only = container.dataset.filter;
      const exclude = container.dataset.exclude;
      const limit = parseInt(container.dataset.limit || "0", 10);
      if (only && only !== "All") items = items.filter((p) => p.category === only);
      if (exclude) items = items.filter((p) => p.slug !== exclude);
      if (limit > 0) items = items.slice(0, limit);
      container.innerHTML = items.map(productCard).join("");
      observeReveals();
    });
  }

  function drawShop(category) {
    const grid = $("[data-shop-grid]");
    if (!grid) return;
    shopCategory = category || "All";
    const buttons = $$("[data-filter]");
    const count = $("[data-shop-count]");
    const catalog = visibleProducts();
    const items =
      shopCategory === "All"
        ? catalog
        : catalog.filter((p) => p.category === shopCategory);
    grid.innerHTML = items.length
      ? items.map(productCard).join("")
      : `<div class="empty-state" style="grid-column:1/-1">New pieces are being made. <a href="custom.html" style="color:var(--terracotta);font-weight:700">Request a custom order</a>.</div>`;
    if (count) count.textContent = `${items.length} piece${items.length === 1 ? "" : "s"}`;
    buttons.forEach((b) => b.classList.toggle("active", b.dataset.filter === shopCategory));
    observeReveals();
  }

  function renderShop() {
    const grid = $("[data-shop-grid]");
    if (!grid) return;
    if (!shopBound) {
      const requested = new URLSearchParams(location.search).get("category");
      if (requested && PRODUCTS.some((product) => product.category === requested)) {
        shopCategory = requested;
      }
      $$("[data-filter]").forEach((button) => {
        button.addEventListener("click", () => drawShop(button.dataset.filter));
      });
      shopBound = true;
    }
    drawShop(shopCategory);
  }

  function renderProductPage() {
    const root = $("[data-product-page]");
    if (!root) return;
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("slug");
    const product = PRODUCTS.find((p) => p.slug === slug);

    if (!product) {
      root.innerHTML = `
        <div class="empty-state" style="padding:80px 20px">
          <h1 style="font-family:var(--serif);font-weight:500">This piece has moved.</h1>
          <p>We could not find that product. Browse the current collection or ask us in chat.</p>
          <a class="btn btn-primary" href="shop.html">Back to shop</a>
        </div>`;
      return;
    }

    document.title = `${product.name} | ${SITE.brand}`;
    const description = $('meta[name="description"]');
    if (description) description.setAttribute("content", product.short);
    const ogTitle = $('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", `${product.name} | ${SITE.brand}`);
    const ogDescription = $('meta[property="og:description"]');
    if (ogDescription) ogDescription.setAttribute("content", product.short);
    const ogImage = $('meta[property="og:image"]');
    if (ogImage) ogImage.setAttribute("content", new URL(product.images[0], window.location.href).href);

    const schema = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      image: [new URL(product.images[0], window.location.href).href],
      description: product.description,
      brand: { "@type": "Brand", name: SITE.brand },
      offers: {
        "@type": "Offer",
        priceCurrency: "INR",
        price: String(product.price),
        availability: "https://schema.org/MadeToOrder",
        url: window.location.href
      }
    };
    let schemaScript = document.getElementById("product-schema");
    if (!schemaScript) {
      schemaScript = document.createElement("script");
      schemaScript.type = "application/ld+json";
      schemaScript.id = "product-schema";
      document.head.appendChild(schemaScript);
    }
    schemaScript.textContent = JSON.stringify(schema);

    const compare = product.compareAt
      ? `<span class="strike">${inr.format(product.compareAt)}</span>`
      : "";
    const thumbs =
      product.images.length > 1
        ? `<div class="gallery-thumbs">${product.images
            .map(
              (src, index) =>
                `<button type="button" class="${index === 0 ? "active" : ""}" data-image="${escapeHTML(src)}" aria-label="View image ${index + 1}"><img src="${escapeHTML(src)}" alt=""></button>`
            )
            .join("")}</div>`
        : "";

    const colors = product.colors
      .map(
        (color, index) =>
          `<button type="button" class="swatch ${index === 0 ? "active" : ""}" data-color="${escapeHTML(color)}">${escapeHTML(color)}</button>`
      )
      .join("");

    root.innerHTML = `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="index.html">Home</a><span>/</span>
        <a href="shop.html">Shop</a><span>/</span>
        <span>${escapeHTML(product.name)}</span>
      </nav>
      <div class="product-layout">
        <div>
          <div class="gallery-main">
            <img id="galleryMain" src="${escapeHTML(product.images[0])}" alt="${escapeHTML(product.name)} - handmade crochet" width="800" height="1000">
          </div>
          ${thumbs}
        </div>
        <div class="product-info">
          <div class="product-meta">${escapeHTML(product.category)}</div>
          <h1>${escapeHTML(product.name)}</h1>
          <div class="price-row">
            <span class="price" id="productPrice">${inr.format(product.price)}</span>
            ${compare}
          </div>
          <p class="desc">${escapeHTML(product.description)}</p>

          <div class="option-group">
            <label>Choose a palette</label>
            <div class="swatches" id="colorSwatches">${colors}</div>
          </div>

          <div class="option-group">
            <label for="qtyInput">Quantity</label>
            <div class="qty">
              <button type="button" data-qty="-1" aria-label="Decrease quantity">−</button>
              <input id="qtyInput" type="number" value="1" min="1" max="20" inputmode="numeric" aria-label="Quantity">
              <button type="button" data-qty="1" aria-label="Increase quantity">+</button>
            </div>
          </div>

          <div class="buy-actions">
            <a class="btn btn-chat btn-block" id="orderButton" data-order href="#" target="_blank" rel="noopener">
              Order on WhatsApp
            </a>
            <a class="btn btn-outline btn-block" id="questionButton" data-order href="#" target="_blank" rel="noopener">
              Ask on WhatsApp
            </a>
          </div>
          <p class="buy-note order-help" data-order-help></p>

          <div class="buy-note">✦ Made to order in ${escapeHTML(product.makeTime)} · Ships pan-India</div>
          <div class="buy-note">✦ Free shipping on orders over <span data-free-shipping>${inr.format(SITE.freeShipping || 999)}</span></div>
          <div class="buy-note">✦ Gift wrap and care card included</div>

          <div class="product-accordion">
            <details open>
              <summary>Details & materials</summary>
              <div class="acc-body">${escapeHTML(product.details)}</div>
            </details>
            <details>
              <summary>Care</summary>
              <div class="acc-body">${escapeHTML(product.care)}</div>
            </details>
            <details>
              <summary>Shipping & returns</summary>
              <div class="acc-body">Made to order, then dispatched in ${escapeHTML(product.makeTime)}. Delivery usually takes 3-7 business days after dispatch. Custom and personalized pieces are non-returnable. If a parcel arrives damaged, send an unboxing video within 48 hours and we will make it right.</div>
            </details>
            <details>
              <summary>What's included</summary>
              <div class="acc-body">${product.includes.map((x) => escapeHTML(x)).join(" · ")}</div>
            </details>
          </div>
        </div>
      </div>`;

    let selectedColor = product.colors[0];
    let quantity = 1;

    const orderButton = $("#orderButton");
    const questionButton = $("#questionButton");
    const qtyInput = $("#qtyInput");

    function updateLinks() {
      const total = product.price * quantity;
      const orderMessage = [
        `Hi ${SITE.brand}! I'd like to order:`,
        `Product: ${product.name}`,
        `Palette: ${selectedColor}`,
        `Quantity: ${quantity}`,
        `Price: ${inr.format(product.price)} x ${quantity} = ${inr.format(total)}`,
        "Please confirm availability and the delivery date."
      ].join("\n");
      orderButton.href = orderLink(orderMessage);
      orderButton.dataset.orderMessage = orderMessage;
      const questionMessage = `Hi ${SITE.brand}! I have a question about the ${product.name} (${inr.format(
        product.price
      )}).`;
      questionButton.href = orderLink(questionMessage);
      questionButton.dataset.orderMessage = questionMessage;
      $$("[data-order-help]").forEach((el) => (el.textContent = orderHelpNote()));
    }

    $$("#colorSwatches .swatch").forEach((button) => {
      button.addEventListener("click", () => {
        selectedColor = button.dataset.color;
        $$("#colorSwatches .swatch").forEach((b) => b.classList.toggle("active", b === button));
        updateLinks();
      });
    });

    $$("[data-qty]").forEach((button) => {
      button.addEventListener("click", () => {
        quantity = Math.max(1, Math.min(20, quantity + parseInt(button.dataset.qty, 10)));
        qtyInput.value = quantity;
        updateLinks();
      });
    });
    qtyInput.addEventListener("input", () => {
      quantity = Math.max(1, Math.min(20, parseInt(qtyInput.value, 10) || 1));
      qtyInput.value = quantity;
      updateLinks();
    });

    $$(".gallery-thumbs button").forEach((button) => {
      button.addEventListener("click", () => {
        $("#galleryMain").src = button.dataset.image;
        $$(".gallery-thumbs button").forEach((b) => b.classList.toggle("active", b === button));
      });
    });

    updateLinks();

    const related = $("[data-related]");
    if (related) {
      const items = visibleProducts().filter((p) => p.slug !== product.slug).slice(0, 3);
      related.innerHTML = items.map(productCard).join("");
      observeReveals();
    }
  }

  // Five quick taps on the header brand open the hidden studio panel. A plain
  // single tap still goes home after a short pause so the gesture can work.
  function setupAdminGesture() {
    const REQUIRED_TAPS = 6;
    const WINDOW_MS = 3000;
    const SETTLE_MS = 800;

    $$("[data-admin-tap]").forEach((link) => {
      let taps = 0;
      let firstTap = 0;
      let settleTimer = 0;

      const reset = () => {
        taps = 0;
        firstTap = 0;
        clearTimeout(settleTimer);
        settleTimer = 0;
      };

      link.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (event.button !== 0) return;
        event.preventDefault();

        const now = Date.now();
        if (!firstTap || now - firstTap > WINDOW_MS) {
          taps = 0;
          firstTap = now;
        }
        taps += 1;
        clearTimeout(settleTimer);

        // The secret gesture is exactly six taps, all inside three seconds.
        if (taps >= REQUIRED_TAPS) {
          reset();
          if (navigator.vibrate) navigator.vibrate(35);
          window.location.href = "admin.html";
          return;
        }

        // A normal single tap still opens the home page, but waits long enough
        // for the owner to continue the six-tap pattern.
        settleTimer = setTimeout(() => {
          if (taps >= REQUIRED_TAPS) return;
          window.location.href = link.getAttribute("href") || "index.html";
        }, SETTLE_MS);
      });
    });
  }

  function setupCustomForm() {
    const form = $("[data-custom-form]");
    if (!form) return;
    const success = $("[data-form-success]");

    // Custom pieces need roughly 7-14 days to make and shipping adds more,
    // so the customer must not schedule an order for today or earlier.
    const dateInput = document.querySelector("#date");
    let customMinDate = "";
    if (dateInput) {
      const minDate = new Date();
      minDate.setDate(minDate.getDate() + 7);
      customMinDate = `${minDate.getFullYear()}-${String(minDate.getMonth() + 1).padStart(2, "0")}-${String(minDate.getDate()).padStart(2, "0")}`;
      dateInput.setAttribute("min", customMinDate);
      dateInput.setCustomValidity("");
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const dateInputCheck = document.querySelector("#date");
      if (dateInputCheck) {
        const minDate = customMinDate;
        dateInputCheck.setCustomValidity(
          dateInputCheck.value && dateInputCheck.value < minDate
            ? "Custom pieces take about 7-14 days to make, so please choose a date at least 7 days ahead."
            : ""
        );
      }
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const name = String(data.get("name") || "").trim();
      const city = String(data.get("city") || "").trim();
      const product = String(data.get("product") || "").trim();
      const occasion = String(data.get("occasion") || "").trim();
      const date = String(data.get("date") || "").trim();
      const budget = String(data.get("budget") || "").trim();
      const colors = String(data.get("colors") || "").trim();
      const notes = String(data.get("notes") || "").trim();

      const message = [
        `Hi ${SITE.brand}! I'd like a custom crochet order.`,
        `Name: ${name}`,
        `City: ${city}`,
        `Product: ${product}`,
        occasion ? `Occasion: ${occasion}` : "",
        `Date needed: ${date}`,
        budget ? `Budget: ${budget}` : "",
        colors ? `Colors: ${colors}` : "",
        notes ? `Notes: ${notes}` : "",
        "I understand custom orders take 7-14 days and require a 50% advance."
      ]
        .filter(Boolean)
        .join("\n");

      const target = orderLink(message);
      const needsCopy = !useWhatsApp() || !canPrefill();
      const copied = needsCopy ? copyText(message) : Promise.resolve(true);
      window.open(target, "_blank", "noopener");
      if (success) {
        success.classList.add("show");
        success.textContent = useWhatsApp() && canPrefill()
          ? "WhatsApp is opening with your request already written. Press send and we will reply shortly."
          : useWhatsApp()
            ? "Your request is copied. Paste it in WhatsApp and press send."
            : "Your request is copied. Paste it in the Instagram DM and press send.";
        success.scrollIntoView({ behavior: "smooth", block: "center" });
        copied.then((ok) => {
          if (!ok && needsCopy) {
            success.textContent = useWhatsApp()
              ? "WhatsApp is open. Copy your details into the chat and send."
              : "Your DM is open. Copy your details into the chat and send.";
          }
        });
      }
    });
  }

  function setupMenu() {
    const toggle = $("[data-menu-toggle]");
    const links = $("[data-nav-links]");
    if (!toggle || !links) return;

    function close() {
      links.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("menu-open");
    }

    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("menu-open", open);
    });

    $$("a", links).forEach((link) => link.addEventListener("click", close));
    window.addEventListener("resize", () => {
      if (window.innerWidth > 820) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
  }

  function setActiveNav() {
    const path = window.location.pathname.split("/").pop() || "index.html";
    $$("[data-nav-links] a").forEach((link) => {
      const href = link.getAttribute("href");
      if (href === path) link.setAttribute("aria-current", "page");
    });
    $$(".mobile-bar a").forEach((link) => {
      const href = link.getAttribute("href");
      if (href === path) link.classList.add("active");
    });
  }

  let observer;
  function observeReveals() {
    if (!("IntersectionObserver" in window)) {
      $$(".reveal").forEach((el) => el.classList.add("visible"));
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
      );
    }
    $$(".reveal:not(.visible)").forEach((el) => observer.observe(el));
  }

  function refreshStoreUI() {
    applySiteConfig();
    renderProductContainers();
    renderShop();
    renderProductPage();
    observeReveals();
  }

  async function hydrateCloud() {
    const cloud = SITE.cloud;
    if (!cloud || !cloud.enabled || !cloud.config) return;
    try {
      const url = new URL("assets/js/firebase-cloud.js?v=3", document.baseURI).href;
      const mod = await import(url);
      const payload = await mod.fetchStudio(cloud.config, cloud.docPath || "studios/pyaar-se-bunaa");
      if (!payload) return;
      applyCloudPayload(payload);
      refreshStoreUI();
    } catch (error) {
      // Static files are the fallback. A failed cloud read must never stop
      // the shop from loading.
      if (window.console && console.warn) {
        console.warn("[Pyaar Se Bunaa] Cloud catalogue unavailable:", error && error.message);
      }
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    refreshStoreUI();
    setupCustomForm();
    setupMenu();
    setupAdminGesture();
    setActiveNav();
    hydrateCloud();
  });
})();
