import { getSession } from "../services/sessionRepository.js";
import { HttpError, badRequest, forbidden, notFound } from "../lib/errors.js";

export class SessionManager {
  static async validateSession(sessionId, auth) {
    if (!sessionId) throw badRequest("sessionId is required");

    const session = await getSession(sessionId);
    if (!session) throw notFound("Session not found");

    if (String(session.userId) !== String(auth.userId) && auth.role !== "Super Admin") {
      throw forbidden("You do not own this session");
    }

    if (!session.dotnetSubtype && (session.subtype || session.Subtype)) {
      session.dotnetSubtype = session.subtype || session.Subtype;
    }

    // There is no local/mock execution: without an ECS task nothing can run the code.
    // (FORCE_MOCK_EXECUTION, which produced simulated output, was removed.)
    if (!session.taskArn) {
      throw new HttpError(
        "No lab container is running for this session, so the code cannot be executed. Restart the lab and try again.",
        503,
        { code: "EXECUTION_ENVIRONMENT_UNAVAILABLE", retryable: false },
      );
    }

    if (session.status !== "running") {
      throw new HttpError("The lab container is not running yet. Wait until the lab is ready, then run again.", 409, {
        code: "CONTAINER_NOT_RUNNING",
        retryable: true,
      });
    }

    return session;
  }
}
