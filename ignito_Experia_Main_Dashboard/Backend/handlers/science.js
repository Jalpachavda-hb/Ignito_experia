/** Owner Dashboard proxy for 3D Science Lab (Chemistry + Physics simulations) administration. */
const TIMEOUT_MS = 30_000;
const studentApiBase = () => (process.env.STUDENT_API_URL || "http://localhost:8080/api").replace(/\/+$/, "");

export async function scienceAdminHandler(req, res) {
  const path = String(req.params[0] || "");
  if (!/^[a-z0-9_.-]+(\/[a-z0-9_.-]+){0,3}$/i.test(path)) {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  const query = new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === "string")).toString();
  try {
    const upstream = await fetch(`${studentApiBase()}/science/admin/${path}${query ? `?${query}` : ""}`, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Service-Token": process.env.INTERNAL_SERVICE_TOKEN || "ignito-internal-service-secret-token",
        "X-Owner-Id": String(req.auth?.ownerId || "owner"),
      },
      body: ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await upstream.json();
    if (upstream.status === 401) {
      return res.status(502).json({
        success: false,
        message: "The student server refused the service token. Set the same INTERNAL_SERVICE_TOKEN on both servers.",
      });
    }
    return res.status(upstream.status).json(body);
  } catch (err) {
    console.error("[scienceAdmin]", err.message);
    return res.status(502).json({ success: false, message: "The science lab service cannot be reached." });
  }
}
