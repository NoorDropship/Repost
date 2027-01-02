(function () {
  let client = null;
  let clientSignature = "";

  function config() {
    return window.DOKKANIO_SUPABASE_CONFIG || null;
  }

  function getClient() {
    const current = config();
    if (!current || !window.supabase || typeof window.supabase.createClient !== "function") return null;
    const signature = `${current.url}|${current.publishableKey}`;
    if (!client || clientSignature !== signature) {
      client = window.supabase.createClient(current.url, current.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
      clientSignature = signature;
    }
    return client;
  }

  function isLiveUser(user) {
    return !!(config() && user && user.id && !String(user.id).startsWith("demo-"));
  }

  function isAdmin(user) {
    return !!(user && user.app_metadata && user.app_metadata.role === "admin");
  }

  function message(error, fallback) {
    return error && error.message ? error.message : fallback;
  }

  function unwrap(result) {
    if (result.error) throw new Error(message(result.error, "Supabase request failed"));
    return result.data;
  }

  function supplierFor(product) {
    const image = String(product.image_url || product.image || "").toLowerCase();
    if (image.includes("banglashoppers")) return "BanglaShoppers";
    if (image.includes("mohasagor")) return "Mohasagor";
    if (image.includes("dropshipping")) return "Dropshipping";
    if (image.includes("azanwholesale")) return "Azan Wholesale";
    return product.supplier || product.supplier_name || "";
  }

  function mapStore(row) {
    return {
      id: row.id,
      name: row.store_name || "My Dokkanio Store",
      slug: row.slug || "",
      theme: row.theme || "midnight",
      template: "landing",
      font: "Inter",
      accent: "#6758df",
      custom_css: row.custom_css || ""
    };
  }

  function mapProduct(row) {
    return Object.assign({}, row, {
      id: row.id,
      title: row.title || "Product",
      price: Number(row.price) || 0,
      image_url: row.image_url || "",
      description: row.description || "",
      category: row.category || "",
      supplier: supplierFor(row)
    });
  }

  function mapOrder(row) {
    return Object.assign({}, row, {
      id: row.id,
      customer: row.customer_name || "",
      email: row.customer_phone || "",
      channel: row.payment_method || "COD",
      date: row.created_at || row.date || "",
      amount: Number(row.amount) || 0
    });
  }

  function mapTicket(row) {
    let messages = row.messages;
    if (typeof messages === "string") {
      try { messages = JSON.parse(messages); } catch (_) { messages = []; }
    }
    if (!Array.isArray(messages)) messages = [];
    return Object.assign({}, row, {
      id: String(row.ticket_id || row.id),
      uuid: row.id || "",
      subject: row.subject || "Support request",
      category: row.category || "General",
      status: row.status || "Open",
      escalated: !!row.escalated,
      messages,
      date: row.created_at ? String(row.created_at).slice(0, 10) : row.date || ""
    });
  }

  function slugBase(user) {
    const source = String((user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email || "store");
    return source.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "store";
  }

  async function loadWorkspace(user) {
    const db = getClient();
    if (!db || !isLiveUser(user)) throw new Error("Live Supabase authentication is required");
    const storeRows = unwrap(await db.from("stores").select("*").eq("owner_id", user.id).order("created_at", { ascending: true })) || [];
    let storeRow = storeRows.find((row) => !["catalog", "catalog-archive"].includes(row.slug)) || storeRows[0] || null;
    if (!storeRow) {
      const name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || `${slugBase(user)} store`;
      const slug = `${slugBase(user)}-${Math.floor(100 + Math.random() * 900)}`;
      storeRow = unwrap(await db.from("stores").insert({
        owner_id: user.id,
        slug,
        store_name: name,
        bkash_number: (user.user_metadata && user.user_metadata.bkash) || "",
        theme: "midnight",
        custom_css: ""
      }).select().single());
    }
    /* r143: an opened account shows ITS real details in Settings - backfill the store's
       name and bKash number from the signup metadata when they are still missing/generic */
    try {
      const metaName = String((user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || "").trim();
      const metaBkash = String((user.user_metadata && user.user_metadata.bkash) || "").trim();
      const patch = {};
      if (metaName && (!storeRow.store_name || storeRow.store_name === "My Dokkanio Store")) patch.store_name = metaName;
      if (metaBkash && !storeRow.bkash_number) patch.bkash_number = metaBkash;
      if (Object.keys(patch).length) {
        const upd = unwrap(await db.from("stores").update(patch).eq("id", storeRow.id).select().single());
        if (upd) storeRow = upd;
      }
    } catch (_eBackfill) {}
    const storeIds = storeRows.map((row) => row.id).filter(Boolean);
    if (!storeIds.includes(storeRow.id)) storeIds.push(storeRow.id);
    const [productsResult, ordersResult, ticketsResult] = await Promise.all([
      db.from("products").select("*").eq("store_id", storeRow.id).order("created_at", { ascending: false }),
      db.from("orders").select("*").in("store_id", storeIds).order("created_at", { ascending: false }),
      db.from("tickets").select("*").eq("user_id", user.id).order("created_at", { ascending: false })
    ]);
    const warnings = [];
    if (productsResult.error) warnings.push("Products could not be refreshed from Supabase");
    if (ordersResult.error) warnings.push("Orders could not be refreshed from Supabase");
    if (ticketsResult.error) warnings.push("Ticket sync is unavailable; tickets will remain in this browser");
    return {
      store: mapStore(storeRow),
      products: productsResult.error ? null : (productsResult.data || []).map(mapProduct),
      orders: ordersResult.error ? null : (ordersResult.data || []).map(mapOrder),
      tickets: ticketsResult.error ? null : (ticketsResult.data || []).map(mapTicket),
      settings: {
        fullName: (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || "",
        phone: storeRow.bkash_number || storeRow.nagad_number || "",
        city: "Dhaka, Bangladesh",
        sound: true,
        autoCredit: true,
        paymentMethod: "COD"
      },
      warnings
    };
  }

  async function saveStore(user, store) {
    const db = getClient();
    if (!db || !isLiveUser(user) || !store.id) return store;
    const payload = {
      store_name: store.name || "My Dokkanio Store",
      theme: store.theme || "midnight"
    };
    if (store.slug) payload.slug = store.slug;
    if (store.phone) {
      payload.bkash_number = store.phone;
      payload.nagad_number = store.phone;
    }
    unwrap(await db.from("stores").update(payload).eq("id", store.id).eq("owner_id", user.id));
    return store;
  }

  async function saveProduct(user, store, product) {
    const db = getClient();
    if (!db || !isLiveUser(user)) return product;
    if (!store.id) throw new Error("Your store is still loading; try again in a moment");
    const payload = {
      store_id: store.id,
      title: String(product.title || "Product").trim().slice(0, 300),
      price: Math.max(0, Number(product.price) || 0),
      image_url: String(product.image_url || ""),
      description: String(product.description || ""),
      category: String(product.category || "").slice(0, 60)
    };
    const optional = {};
    if (product.stock !== undefined && product.stock !== null) optional.stock = product.stock;
    if (product.stock_status) optional.stock_status = product.stock_status;
    let result = await db.from("products").insert(Object.assign({}, payload, optional)).select().single();
    if (result.error && Object.keys(optional).length && /column|stock|schema/i.test(message(result.error, ""))) {
      result = await db.from("products").insert(payload).select().single();
    }
    const saved = unwrap(result);
    return mapProduct(Object.assign({}, product, payload, saved || {}));
  }

  /* r130: edit an existing store product (name, price, category) in place */
  async function updateProduct(user, store, product) {
    const db = getClient();
    if (!db || !isLiveUser(user)) return product;
    if (!store.id) throw new Error("Your store is still loading; try again in a moment");
    const payload = {
      title: String(product.title || "Product").trim().slice(0, 300),
      price: Math.max(0, Number(product.price) || 0),
      category: String(product.category || "").slice(0, 60)
    };
    if (product.description !== undefined) payload.description = String(product.description || "");
    if (product.image_url) payload.image_url = String(product.image_url);
    const result = await db.from("products").update(payload).eq("id", product.id).eq("store_id", store.id).select().single();
    const saved = unwrap(result);
    return mapProduct(Object.assign({}, product, payload, saved || {}));
  }

  function catalogQuery(db, catalogId, selection, options) {
    let query = db.from("products").select(selection, { count: "exact" }).eq("store_id", catalogId).ilike("image_url", "%mohasagor%");
    if (options.query) query = query.ilike("title", `%${String(options.query).replace(/[%_\\]/g, "\\$&")}%`);
    /* r126: category chips filter by PREFIX ("Women" also matches "Women|Saree & Lehenga");
       a category containing "|" is an exact sub-category match. */
    if (options.category) {
      if (String(options.category).includes("|")) query = query.eq("category", options.category);
      else query = query.ilike("category", `${String(options.category).replace(/[%_\\]/g, "\\$&")}%`);
    }
    return query.order("created_at", { ascending: false }).range(options.offset, options.offset + options.limit - 1);
  }

  async function fetchSupplierCatalog(options) {
    const db = getClient();
    if (!db) throw new Error("Live Supabase configuration is required to load the supplier catalog");
    const opts = Object.assign({ offset: 0, limit: 100, query: "", category: "" }, options || {});
    opts.offset = Math.max(0, Number(opts.offset) || 0);
    opts.limit = Math.max(1, Math.min(200, Number(opts.limit) || 100));
    opts.query = String(opts.query || "").trim().slice(0, 100);
    opts.category = String(opts.category || "").trim().slice(0, 100);
    const catalog = unwrap(await db.from("stores").select("id").eq("slug", "catalog").maybeSingle());
    if (!catalog) return { products: [], total: 0, offset: 0, limit: opts.limit, hasMore: false };
    const selections = [
      "id,title,price,image_url,description,category,stock,stock_status",
      "id,title,price,image_url,description,category",
      "id,title,price,image_url,category"
    ];
    let result = null;
    let lastError = null;
    for (const selection of selections) {
      result = await catalogQuery(db, catalog.id, selection, opts);
      if (!result.error) break;
      lastError = result.error;
    }
    if (!result || result.error) throw new Error(message(lastError, "Could not load the Supplier Catalog"));
    const products = (result.data || []).map(mapProduct);
    const total = typeof result.count === "number" ? result.count : null;
    return {
      products,
      total,
      offset: opts.offset,
      limit: opts.limit,
      hasMore: total == null ? products.length === opts.limit : opts.offset + products.length < total
    };
  }

  async function listTickets(user, admin) {
    const db = getClient();
    if (!db || !isLiveUser(user)) throw new Error("Live Supabase authentication is required");
    let query = db.from("tickets").select("*").order("created_at", { ascending: false });
    if (!admin) query = query.eq("user_id", user.id);
    return (unwrap(await query) || []).map(mapTicket);
  }

  async function createTicket(user, store, ticket) {
    const db = getClient();
    if (!db || !isLiveUser(user)) throw new Error("Live Supabase authentication is required");
    const payload = {
      ticket_id: ticket.id,
      user_id: user.id,
      store_id: store && store.id && !String(store.id).startsWith("store-") ? store.id : null,
      subject: ticket.subject,
      category: ticket.category || "General",
      status: ticket.status || "Open",
      escalated: !!ticket.escalated,
      messages: ticket.messages || [],
      created_at: ticket.created_at || new Date().toISOString()
    };
    const saved = unwrap(await db.from("tickets").insert(payload).select().single());
    return mapTicket(Object.assign({}, payload, saved || {}));
  }

  async function updateTicket(ticket) {
    const db = getClient();
    if (!db || !ticket.uuid) return ticket;
    const payload = {
      subject: ticket.subject,
      category: ticket.category || "General",
      status: ticket.status || "Open",
      escalated: !!ticket.escalated,
      messages: ticket.messages || [],
      updated_at: new Date().toISOString()
    };
    const saved = unwrap(await db.from("tickets").update(payload).eq("id", ticket.uuid).select().single());
    return mapTicket(Object.assign({}, ticket, payload, saved || {}));
  }

  async function isSlugTaken(slug, currentId) {
    const db = getClient();
    if (!db) return false;
    let query = db.from("stores").select("id").eq("slug", slug);
    if (currentId) query = query.neq("id", currentId);
    const row = unwrap(await query.maybeSingle());
    return !!row;
  }

  async function getSession() {
    const db = getClient();
    if (!db) return { data: { session: null }, error: null };
    return db.auth.getSession();
  }

  window.DokkanioLive = {
    getClient,
    getSession,
    isLiveUser,
    isAdmin,
    loadWorkspace,
    saveStore,
    saveProduct,
    updateProduct,
    fetchSupplierCatalog,
    listTickets,
    createTicket,
    updateTicket,
    isSlugTaken,
    mapStore,
    mapProduct,
    mapOrder,
    mapTicket
  };
})();
