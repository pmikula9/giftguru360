import { jsonPrivate, requireAccount } from "@/lib/auth";
import {
  clearIdeaFeedback,
  listFeedbackForPerson,
  signalFromIdea,
  upsertIdeaFeedback,
  type FeedbackVote,
} from "@/lib/feedback";
import { getPersonForOwner, trimField } from "@/lib/people";

function parseVote(raw: unknown): FeedbackVote | "clear" | null {
  if (raw === "up" || raw === "down") return raw;
  if (raw === null || raw === "clear" || raw === "") return "clear";
  return null;
}

/**
 * POST — set or clear thumbs feedback for a gift idea on a saved person.
 * GET  — ?personId=… list remembered feedback for that person.
 */
export async function GET(request: Request) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  const personId = new URL(request.url).searchParams.get("personId")?.trim() || "";
  if (!personId) {
    return jsonPrivate({ error: "personId is required." }, { status: 400 });
  }

  try {
    const person = await getPersonForOwner(identity, personId);
    if (!person) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }
    const feedback = await listFeedbackForPerson(identity, personId);
    return jsonPrivate({ feedback });
  } catch {
    return jsonPrivate(
      { error: "Couldn’t load feedback right now." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const identity = await requireAccount(request);
  if (identity instanceof Response) return identity;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const personId = trimField(body.personId, 80);
    if (!personId) {
      return jsonPrivate(
        { error: "Save this person first to remember thumbs for later searches." },
        { status: 400 },
      );
    }

    const person = await getPersonForOwner(identity, personId);
    if (!person) {
      return jsonPrivate({ error: "Person not found." }, { status: 404 });
    }

    const ideaBody =
      body.idea && typeof body.idea === "object"
        ? (body.idea as Record<string, unknown>)
        : body;
    const name = trimField(ideaBody.name ?? ideaBody.title, 200);
    if (!name) {
      return jsonPrivate({ error: "Gift idea title is required." }, { status: 400 });
    }

    const vote = parseVote(body.vote);
    if (!vote) {
      return jsonPrivate(
        { error: "vote must be up, down, or clear." },
        { status: 400 },
      );
    }

    if (vote === "clear") {
      await clearIdeaFeedback(identity, personId, name);
      return jsonPrivate({
        cleared: true,
        signal: signalFromIdea(
          {
            id: typeof ideaBody.id === "string" ? ideaBody.id : undefined,
            name,
            category:
              typeof ideaBody.category === "string" ? ideaBody.category : undefined,
            primaryAngle:
              typeof ideaBody.primaryAngle === "string"
                ? ideaBody.primaryAngle
                : null,
            whyItFits:
              typeof ideaBody.whyItFits === "string" ? ideaBody.whyItFits : undefined,
          },
          "up",
        ),
      });
    }

    const feedback = await upsertIdeaFeedback(
      identity,
      personId,
      {
        id: typeof ideaBody.id === "string" ? ideaBody.id : undefined,
        name,
        category:
          typeof ideaBody.category === "string" ? ideaBody.category : undefined,
        primaryAngle:
          typeof ideaBody.primaryAngle === "string" ? ideaBody.primaryAngle : null,
        whyItFits:
          typeof ideaBody.whyItFits === "string" ? ideaBody.whyItFits : undefined,
      },
      vote,
    );

    return jsonPrivate({ feedback }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "title_required") {
      return jsonPrivate({ error: "Gift idea title is required." }, { status: 400 });
    }
    return jsonPrivate(
      { error: "Couldn’t save that feedback." },
      { status: 500 },
    );
  }
}
