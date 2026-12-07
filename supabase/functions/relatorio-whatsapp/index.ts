import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.110.7";

const functionName = "relatorio-whatsapp";
const bucket = "relatorios-whatsapp";
const maxPdfSize = 8 * 1024 * 1024;
const maxAliasLength = 30;
const aliasPrefix = "relatorio-";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};
const responseHeaders = { ...cors, "Cache-Control": "no-store" };
const authOptions = { persistSession: false, autoRefreshToken: false };

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { status, headers: responseHeaders });
}

function reportAliases(name: string, monthYear: string, shareId: string) {
  const period = `-${monthYear}`;
  const maxNameLength = maxAliasLength - aliasPrefix.length - period.length;
  const shareKey = shareId.replaceAll("-", "");
  const suffixLength = Math.max(5, Math.min(8, maxNameLength - name.length - 1));
  const suffixes = ["", `-${shareKey.slice(0, suffixLength)}`, `-${shareKey.slice(-suffixLength)}`];

  return suffixes.map((suffix) => {
    const shortName = name.slice(0, maxNameLength - suffix.length).replace(/-+$/, "");
    return `${aliasPrefix}${shortName}${suffix}${period}`;
  });
}

async function redirectTarget(link: string) {
  // Give each check a fresh cache key so a lookup before creation cannot cache
  // a 404 for the URL shared with the recipient.
  const checkUrl = new URL(link);
  const checkKey = "report_check";
  const checkValue = crypto.randomUUID();
  checkUrl.searchParams.set(checkKey, checkValue);
  const response = await fetch(checkUrl, { redirect: "manual", signal: AbortSignal.timeout(7000) });
  const location = response.headers.get("location");
  await response.body?.cancel();
  if (response.status >= 300 && response.status < 400 && location) {
    const target = new URL(location, checkUrl);
    if (target.searchParams.get(checkKey) === checkValue) target.searchParams.delete(checkKey);
    return target;
  }
  return null;
}

async function createShortLink(alias: string, destination: string, apiToken: string):
  Promise<{ link: string } | { occupied: true } | { error: string; status: number }> {
  const link = `https://tinyurl.com/${alias}`;
  const current = await redirectTarget(link);
  if (current?.href === destination) return { link };
  if (current && current.hostname !== "tinyurl.com" && current.hostname !== "www.tinyurl.com") {
    return { occupied: true };
  }

  const response = await fetch("https://api.tinyurl.com/create", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ url: destination, domain: "tinyurl.com", alias }),
    signal: AbortSignal.timeout(8000),
  });
  const result: { errors?: unknown } | null = await response.json().catch(() => null);
  // TinyURL uses 422 for several validation errors, including an occupied alias.
  const aliasTaken = response.status === 409 || (response.status === 422 &&
    Array.isArray(result?.errors) && result.errors.some((message) =>
      typeof message === "string" && /alias.*(?:not available|unavailable|already|taken|in use|exists)/i.test(message)
    ));
  if (response.ok || aliasTaken) {
    // A concurrent request may have registered this report's link first.
    if ((await redirectTarget(link))?.href === destination) return { link };
    if (aliasTaken) return { occupied: true };
  }
  if (response.status === 400 || response.status === 422) {
    return { error: "O TinyURL recusou os dados do link para este PDF.", status: 502 };
  }
  if (response.status === 401 || response.status === 403) {
    return { error: "O TinyURL não autorizou a criação do link.", status: 502 };
  }
  if (response.status === 429) {
    return { error: "O TinyURL atingiu o limite de solicitações. Tente novamente mais tarde.", status: 429 };
  }
  return { error: "O TinyURL não confirmou o link direto do PDF. Tente novamente.", status: 502 };
}

async function servePdf(client: SupabaseClient, path: string, head: boolean) {
  const id = path.slice(0, -4);
  if (!path.endsWith(".pdf") || !uuid.test(id)) {
    return errorResponse("Relatório não encontrado", 404);
  }

  const { data: share, error } = await client.from("relatorios_whatsapp").select("id").eq("id", id).maybeSingle();
  if (error) return errorResponse("Não foi possível carregar o relatório", 502);
  if (!share) return errorResponse("Relatório não encontrado", 404);
  const { data: pdf, error: downloadError } = await client.storage.from(bucket).download(path);
  if (downloadError || !pdf) return errorResponse("Relatório indisponível", 404);

  return new Response(head ? null : pdf, {
    headers: {
      ...responseHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="relatorio.pdf"',
      "Content-Length": String(pdf.size),
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return errorResponse("O serviço de compartilhamento está indisponível", 503);
  }

  const path = new URL(request.url).pathname.split("/").filter(Boolean).at(-1);
  const client = createClient(supabaseUrl, serviceKey, { auth: authOptions });
  try {
    if ((request.method === "GET" || request.method === "HEAD") && path) {
      return await servePdf(client, path, request.method === "HEAD");
    }
    if (request.method !== "POST" || path !== functionName) {
      return errorResponse("Método não permitido", 405);
    }

    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return errorResponse("Entre novamente no app para compartilhar", 401);
    const authClient = createClient(supabaseUrl, anonKey, { auth: authOptions });
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) return errorResponse("Entre novamente no app para compartilhar", 401);

    const apiToken = Deno.env.get("TINYURL_API_TOKEN");
    if (!apiToken) return errorResponse("O token do TinyURL ainda precisa ser configurado", 503);
    if (Number(request.headers.get("content-length")) > maxPdfSize + 16 * 1024) {
      return errorResponse("O relatório excede o limite de 8 MB", 413);
    }
    const body = await request.formData().catch(() => null);
    const personId = body?.get("person_id");
    const period = body?.get("period");
    const pdf = body?.get("pdf");
    if (typeof personId !== "string" || !uuid.test(personId) || typeof period !== "string" ||
      !/^[1-9][0-9]{3}-(0[1-9]|1[0-2])-01$/.test(period) || !(pdf instanceof File) || pdf.type !== "application/pdf") {
      return errorResponse("Dados do relatório inválidos", 400);
    }
    if (pdf.size > maxPdfSize) return errorResponse("O relatório excede o limite de 8 MB", 413);
    if (await pdf.slice(0, 5).text() !== "%PDF-") return errorResponse("Arquivo PDF inválido", 400);

    const { data: person, error: personError } = await client.from("pessoas")
      .select("name").eq("id", personId).eq("user_id", user.id).maybeSingle();
    if (personError) return errorResponse("Não foi possível consultar a pessoa", 502);
    if (!person) return errorResponse("Pessoa não encontrada no seu cadastro", 404);
    const name = person.name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!name) return errorResponse("Use letras ou números no nome da pessoa para gerar o link", 422);
    const monthYear = `${months[Number(period.slice(5, 7)) - 1]}${period.slice(2, 4)}`;

    // Keep one opaque PDF URL per person and month, even when the report is reissued.
    const { error: reserveError } = await client.from("relatorios_whatsapp")
      .upsert({ pessoa_id: personId, periodo: period }, { onConflict: "pessoa_id,periodo", ignoreDuplicates: true });
    if (reserveError) return errorResponse("Não foi possível registrar o relatório", 502);
    const { data: share, error: shareError } = await client.from("relatorios_whatsapp")
      .select("id").eq("pessoa_id", personId).eq("periodo", period).single();
    if (shareError) return errorResponse("Não foi possível localizar o relatório", 502);
    const file = `${share.id}.pdf`;
    const { error: uploadError } = await client.storage.from(bucket)
      .upload(file, pdf, { contentType: "application/pdf", cacheControl: "0", upsert: true });
    if (uploadError) return errorResponse("Não foi possível guardar o PDF. Tente novamente.", 502);

    const destination = new URL(`/functions/v1/${functionName}/${file}`, supabaseUrl).href;
    for (const alias of reportAliases(name, monthYear, share.id)) {
      const shortened = await createShortLink(alias, destination, apiToken);
      if ("error" in shortened) return errorResponse(shortened.error, shortened.status);
      if ("link" in shortened) return Response.json({ link: shortened.link }, { headers: responseHeaders });
    }

    return errorResponse("Os endereços personalizados deste relatório estão ocupados no TinyURL.", 409);
  } catch {
    return errorResponse("Não foi possível preparar o relatório. Tente novamente.", 502);
  }
});
