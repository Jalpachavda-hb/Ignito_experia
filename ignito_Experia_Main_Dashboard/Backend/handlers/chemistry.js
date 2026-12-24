/**
 * Chemistry Lab administration. The chemistry tables belong to the student backend, so this only
 * forwards requests over the internal service channel. authMiddleware + requireOwner run first.
 */
const TIMEOUT_MS = 90_000; // validating a reaction re-runs every published experiment
const studentApiBase = () => (process.env.STUDENT_API_URL || "http://localhost:8080/api").replace(/\/+$/, "");

export async function chemistryAdminHandler(req, res) {
  const path = String(req.params[0] || "");
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+){0,2}$/i.test(path)) return res.status(404).json({ success: false, message: "Not found" });
  const query = new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === "string")).toString();
  try {
    const upstream = await fetch(`${studentApiBase()}/chemistry/admin/${path}${query ? `?${query}` : ""}`, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Service-Token": process.env.INTERNAL_SERVICE_TOKEN || "ignito-internal-service-secret-token",
        "X-Owner-Id": String(req.auth.ownerId),
      },
      body: ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await upstream.json();
    // A 401 here means the two servers disagree on the service token, not that the owner is signed out.
    if (upstream.status === 401) return res.status(502).json({ success: false, message: "The student server refused the service token. Set the same INTERNAL_SERVICE_TOKEN on both servers." });
    return res.status(upstream.status).json(body);
  } catch (err) {
    console.error("[chemistryAdmin]", err.message);
    return res.status(502).json({ success: false, message: "The chemistry laboratory service cannot be reached. Please try again." });
  }
}
