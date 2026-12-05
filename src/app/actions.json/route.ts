import { ACTION_HEADERS, preflight } from "@/lib/actions";

/** Maps human URLs (/m/<market>) to their Action API so Blink clients unfurl them. */
export function GET() {
  return Response.json(
    {
      rules: [
        { pathPattern: "/m/*", apiPath: "/api/actions/m/*" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    },
    { headers: ACTION_HEADERS },
  );
}

export const OPTIONS = preflight;
