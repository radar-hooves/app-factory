# The token exchange

Status: **released in factory 2026.10.44.** Need: the operator's ruling of 17/10/2026 on radar-hooves/master-project#380, through master-project's design session: an Authentik token exchange (RFC 8693) is the factory's one way to carry who is asking. Proof of the mechanism: [`docs/research/2026-10-17-token-exchange-proof.md`](../research/2026-10-17-token-exchange-proof.md).

## Decision

**Every stamped app is both sides of the exchange, through one OAuth2 provider of its own (`client_id` the app's name).** As a client, it trades the signed-in person's `X-authentik-jwt` for a ten-minute token for a named service, or for itself. As a service, it verifies a token minted for it from its own JWKS and gets the `Asker`: the person, the app that asked, and their groups and entitlements on its own application. One estate mapping makes those the entitlements the app's pages gate on, so the page and a persona share one vocabulary. One program, run by Authentik's own `ak shell`, provisions the provider, and every estate runs the same program.

**Cost:** 498 net lines of stamped code, carried by every app: `exchange.py` 304, the `/mcp` gate and tool layer 96, settings 55 and wiring 43. Also 806 lines of tests and fakes and the 107-line provisioning program. Per app: one broker credential, one program run, one deployment setting and two nginx lines. Per estate: nothing beyond the program, which creates the mapping on its first run.

```d2
vars: {d2-config: {layout-engine: elk}}
direction: right

page: "Browser\nsigned in to <app>"
nginx: "nginx\nX-authentik-jwt on /api/agent/"
app: "<app> backend" {
  asking: "Asking.token(audience)"
  gate: "/mcp gate\nExchange.verified"
}
persona: "claude -p\nASKER_TOKEN"
ak: "Authentik\n<app>-exchange provider\n<svc>-exchange provider"
svc: "<svc> backend\nCurrentAsker · /mcp"

page -> nginx -> app.asking
app.asking -> ak: "token exchange\nclient secret from the broker"
app.asking -> svc: "Bearer: aud=<svc>"
app.asking -> persona: "aud=<app>, in its env"
persona -> app.gate: 'Bearer ${ASKER_TOKEN}'
svc -> ak: "JWKS" {style.stroke-dash: 3}
app.gate -> ak: "JWKS" {style.stroke-dash: 3}
```

## What a stamped app gets

- **`exchange.py`.** `Asking.token(audience)` (dependency `CurrentAsking`) mints for this request's person, or for the app itself when no audience is given. It mints once per audience per request, the audiences at the same time, and refuses a token whose `sub` is not the request's `X-authentik-uid`. A token for a service is held per person and audience for the life of the process and reused while 60 s of it remain (`REUSE_MARGIN_SECONDS`), its life read from `expires_in`, else the token's `exp`; this app's own token (no audience) is minted per request, and so is the library token a persona's turn carries in its environment (`Asking.fresh`, held as the freshest), since a cached one can have 60 s left and the turn would meet 401 mid-answer. A reuse never waits on a mint in flight. `Exchange.verified` and the `CurrentAsker` dependency verify a bearer minted for this app: RS256 from its own JWKS, its own `iss` and `aud`, unexpired, carrying `sub` and `client_id`. The JWKS is read one request at a time, again for an unknown `kid` at most once a minute, and at least every ten minutes, so a rotated-out key stops verifying. While it is unreachable a held key keeps answering, and a caller with none is told 503 until a retry is due five seconds on. A refused person (`invalid_grant`) is a 401, so the page signs in again. A refused app (its secret, or a service that does not federate it) or an unreachable Authentik is a 503 that names the cause in the log. No token or secret is logged.
- **A persona that reads collections reads them as the person.** `chat.collections` mints a token with the library as its audience (`<APP>_AGENT_LIBRARY_AUDIENCE`, default `library`) and hands it to the kit's `Collections` (the turn's session gets a freshly minted one, in parallel with the app's own), so the app holds no library secret and the library answers with that person's collections. The listing is held per person for 300 s (`chat.LISTING_SECONDS`), so the page and an ask after it share one call; the library cuts every search to the person's grant and refuses a named collection outside it, so a stale listing delays a change and never widens access ([`agent-console.md`](agent-console.md) §Chat).
- **A persona reaches further services as the person.** Its `chat.yaml` row maps each audience to a URL (`services`, [`agent-console.md`](agent-console.md) §Chat), and a turn's environment gets `<AUDIENCE>_URL` and a freshly minted `<AUDIENCE>_TOKEN`, upper-cased with `-` as `_`, minted beside the library's, which is the same mechanism's first entry. The library is what the question is answered from, so its failure ends the request; any other service that has no URL, or whose exchange refuses, is left out of that turn and logged by audience and cause, and the persona answers. A turn that outlives a token meets 401 at that service, as at the library.
- **A persona's turn carries `ASKER_TOKEN`,** minted for the app, in the run's environment and nowhere else. The persona's `.mcp.json` presents it as `"Authorization": "Bearer ${ASKER_TOKEN}"`.
- **`/mcp` admits the person.** The bearer gate routes a token by its issuer. One from this app's own issuer is verified by the exchange alone, with no userinfo call and no fallback, and the person goes onto the request scope, where no client can write. `mcp.auth.current_asker()` returns them, and `resolve_actor()` answers them as `person <sub>` with no `actors.yaml` row. A person admitted to the app's chat alone reaches none of its tools, as its HTTP routes refuse them (`entitlements.admitted`). A person is held to what the tool's REST counterpart requires. The tool declares it, `@mcp.tool(meta=requires("notes", write=True))` with the module its router or route gates on (`requires()` alone: any admitted person), and FastMCP's `AuthMiddleware(auth=person_may)` checks it with `has_module` on call (a refusal names the missing entitlement) and on list (the tool is hidden). A tool that declares nothing is refused to a person and hidden, so an app can reserve it for machines. `test_mcp_person_gate.py` checks the app’s real list for undeclared tools visible to people and exercises machine grades separately. The template's tools: `health_check` any admitted person, `feedback_get` and `feedback_list` `admin`, `alerts` `admin:write`. A machine asking as its own identity is a person here ([below](#a-machine-asks-as-itself)). The shared machine bearer goes to userinfo and `actors.yaml` as before.
- **Off until configured.** With no `<APP>_EXCHANGE_ISSUER`, personas run with no token and a persona that reads collections answers 503. A deployment that sets the issuer requires the forwarded token: a route reached without one answers 503 and names `X-authentik-jwt`.

## Choices

- **One provider per app, client and service at once.** A service that is also an app (the library) would otherwise need two providers that both want its name as their `client_id`. The proxy provider cannot carry the grant: Authentik resets its grant types on every save (the proof).
- **The `asker` mapping reads the sign-in application.** Authentik's stock entitlements mapping reads the issuing provider's own application, which for this provider is a hidden one. Entitlements defined there would be a second vocabulary beside the page's. The estate's one mapping reads the application whose proxy provider the token's provider federates, and adds the asking `client_id` on an exchange. Measured live: the token carried exactly the page's `X-authentik-entitlements`.
- **The hidden application needs no policy of its own,** except on an Authentik tenant that refuses an application with no binding (`AppAccessWithoutBindings` off): there it admits nobody until it is bound to the groups the sign-in app admits. The subject token proves the sign-in app's policy admitted the person, and a service makes its own cut from `entitlements` and `client_id`. A service that wants Authentik to refuse earlier binds a policy to its `<svc>-exchange` application.
- **Ten minutes.** Revocation is lifetime alone: a token issued before sign-out verifies until it expires (measured live). A service's token is reused until a minute of it is left, so revocation is still lifetime alone. This app's own token is minted per request, because a persona's turn presents it for as long as it runs, and the template's idle timeout per line is 600 s. Ten minutes covers that, and more than twice the slowest measured turn (260 s). A turn that runs longer meets 401 at `/mcp` and is asked again. Set by `EXCHANGE_LIFETIME` per provider.
- **An `ak shell` program, not a blueprint or the authentik MCP.** A blueprint cannot build the federation list from two kinds of lookup (the sign-in proxy by slug, each consumer by client id) without nested tags, and it would read the secret from the worker's environment. The MCP's create tools answer with the client secret in the transcript. The program reads its secret from the environment `portcullis exec` fills, and runs wherever Authentik runs.
- **PyJWT, not FastMCP's `JWTVerifier`** (which `mcp-common`'s `AuthentikVerifier` wraps). That seam answers only accept or deny, so an unreachable JWKS would read as a forged token. FastMCP's HTTP stack also moves between majors. PyJWT keeps the 401 and the 503 apart; Authentik itself runs it.

## Adopting it

**An estate** (atlas, titan, mimir, CASPO's own). Authentik 2026.8 or later, with the default implicit-consent and invalidation flows and a signing key. Whichever app's run comes first creates the `app-factory: asker` mapping, a service's or not.

**An app.**

1. Broker: mint the vault item `<app>-exchange` (field `value`, a random 64 characters) by the credential-lifecycle skill's path D (the broker generates it; path B needs an issuer), never typed, with the catalogue entry `<app>-api-exchange` (the broker's `<vendor>-<surface>` rule refuses `<app>-exchange` as a catalogue name; the app vends the catalogue name). Grant it to the identity that runs step 2 (`front-door` on atlas, `atlas-claude` on titan's and mimir's brokers), in yggdrasil `hosts/poodle64/atlas/modules/services/portcullis-identities.nix` for atlas. A service that only verifies tokens holds no secret of its own and is granted nothing else; an app that asks as a person also grants it to its own consumer identity.
2. Authentik: run the program, with `EXCHANGE_SIGNIN` the slug of the application people sign in to (it differs per estate: the library's is `library` on atlas, `pebblestone-library` on titan and mimir) and `EXCHANGE_CONSUMERS` empty:

   ```bash
   portcullis exec --broker <url> --vend EXCHANGE_CLIENT_SECRET=<app>-exchange.value -- \
     docker exec -i -e EXCHANGE_CLIENT_SECRET -e EXCHANGE_APP=<app> -e EXCHANGE_SIGNIN=<slug> \
       authentik-server <the container's entrypoint, ending in ak> \
       shell -c "import sys; exec(sys.stdin.read())" < authentik/exchange.py
   ```

   On atlas the host has no identity that may vend the secret, so run it inside the container with front-door's identity and three vends: `docker exec -i -e EXCHANGE_APP=… -e EXCHANGE_SIGNIN=… authentik-server portcullis exec --identity front-door --key /secrets/front-door.key --broker http://portcullis:8311 --vend AUTHENTIK_SECRET_KEY=authentik-secret-key.value --vend AUTHENTIK_POSTGRESQL__PASSWORD=authentik-db.password --vend EXCHANGE_CLIENT_SECRET=<app>-api-exchange.value -- dumb-init -- ak shell -c "import sys; exec(sys.stdin.read())" < authentik/exchange.py`.
3. Deployment: `<APP>_EXCHANGE_ISSUER=https://auth.<estate>/application/o/<app>-exchange/` where the stack declares the app's environment: its compose file's `environment:` (godswood) or the per-host `.env` beside a shared compose file. The app must reach the token endpoint at that origin, because Authentik derives `iss` from the host a request reached it on.
4. nginx, in the app's own vhost, never the shared snippet: a `location /api/agent/` (and any other route that calls a service as the person) carrying both lines.

   ```nginx
   auth_request_set $authentik_jwt $upstream_http_x_authentik_jwt;
   proxy_set_header X-authentik-jwt $authentik_jwt;
   ```

5. Take the release: `copier update` to 2026.10.47 or later (.44 to .46 vend the secret under a catalogue name the broker refuses, and fail a fresh stamp's stylelint), add `"pyjwt>=2.13.0"` to `backend/pyproject.toml`, and regenerate `.template-parity.json`. Drop `<APP>_AGENT_LIBRARY_TOKEN`.
6. A persona that uses the app's tools: `"headers": {"Authorization": "Bearer ${ASKER_TOKEN}"}` on the app's own server in its `.mcp.json`. Each write tool checks `current_asker()`'s entitlements.

**A further service** for a persona. The service runs its exchange and lists the app in its `EXCHANGE_CONSUMERS` (**A service**, step 1). The app names it in the persona's own files; no new secret or nginx line:

```yaml
# config/chat.yaml, on the persona's row
  services:
    ledger: ${MYAPP_LEDGER_URL}   # audience: URL; unset leaves the persona without it
```

```json
{ "mcpServers": { "ledger": { "type": "http", "url": "${LEDGER_URL}/mcp/", "headers": { "Authorization": "Bearer ${LEDGER_TOKEN}" } } } }
```

The persona's `permissions.allow` names the tools it may call, and the service holds each write to the person's entitlements. `MYAPP_LEDGER_URL` is declared where the deployment declares the app's environment (step 3).

A persona that reads collections needs the app enrolled as a caller in the library's registry, keyed on the app's client id; the library verifies these tokens at `/api/caller` and cuts the app's grant to the person's entitlements on its own application.

A new entitlement reaches a person only after they sign in again: the outpost's session carries what it read at sign-in, and `X-authentik-entitlements` comes from that session (godswood, 18/10/2026).

**A service** is an app (steps 1 to 5) that other apps ask for people.

1. Re-run the program for it with `EXCHANGE_CONSUMERS="<app> <app> …"`, every app that may ask, the whole list each time, each provisioned first. Authentik refuses an app that is not listed (`invalid_target`).
2. Its bearer routes take `CurrentAsker` (`deps.py`), and its `/mcp` admits the person with no change. It decides the cut from `asker.app` and `asker.entitlements`, which are the person's entitlements on the service's own application.
3. The library, in its own lane: `/api/caller` takes `CurrentAsker`, keys its caller on `asker.app` and intersects that caller's grant with the person's entitlements. A conversation stays the app's, keyed by `asker.app`, because the app's own rows decide who may read a shared answer, and a colleague reads it with their own token. It may accept the caller credential beside the exchange until every consumer has moved.

## Proven

- **CI**, the factory self-test, against `tests/support/fake_authentik.py` over real HTTP (`test_exchange.py`, `test_mcp_auth.py`, `test_agent_api.py`). An app exchanges and a service verifies. Forged, tampered, expired, wrong-audience, HS256 and no-`client_id` tokens are refused. An ended sign-in is a 401, and an unfederated service, a wrong secret or an unreachable Authentik a 503. No token reaches a log line. The library receives a token for itself naming the person and the app. A persona's turn presents a token that verifies as the person who asked, and `/mcp`'s tool sees them with no `actors.yaml` row.
- **Live on atlas,** 17/10/2026, Authentik 2026.8.3, with `scratch-ex*` objects only, 25 of 25. The program ran twice for an app and a service, and the second run changed nothing. A probe person signed in (password, then TOTP) and walked the outpost's handshake. The template's own `Exchange` minted and verified through `auth.<estate>`: RS256 with a kid, 600 s, `sub` the person's `X-authentik-uid`, and `client_id` the app. The groups and entitlements were exactly the page's `X-authentik-*` headers. The service saw its own entitlements and the asking app. Every refusal above held live, and the stamped `/mcp` gate and tool layer saw the person. After sign-out the exchange refused the person, and a token issued before it still verified until its expiry. Every object was removed, and a separate query counted no providers, applications, entitlements, mappings, groups, users, TOTP devices or tokens matching `scratch-ex`. The embedded outpost was back at its 25 providers.

## A machine asks as itself

Need: every caller of an app's `/mcp` names its person and carries that person's entitlements on the app, so `requires()` gates it and `config/actors.yaml` stops being a per-app allow-list (consumer: godswood, radar-hooves/godswood#931, through master-project; the operator's word of 26/11/2026, "users in Authentik is where the permissions are set"). Before this, every Claude Code session presented one shared bearer that `actors.yaml` resolved to one actor, which reached every tool whoever sat behind it.

**Decision.** A machine caller is an Authentik identity: a person for their own device (one app password per device), or a service account for an unattended job, holding entitlements on the app's sign-in application as a browser does. Its broker mints its bearer by the client-credentials grant with that app password at the app's own exchange provider (`client_id` the app, scope `openid profile asker`, at the issuer's origin). The token is a persona's: this app's `iss` and `aud`, the identity's entitlements, `client_id` the app. The gate admits it as an `Asker` and `requires()` holds it. An app writes nothing.

**Cost.** The program gains the grant and nine lines of mapping; stamped code, none (two docstrings). Per estate, the program re-run once per app. Per caller, an app password held by the broker, a producer there, and a `.mcp.json` row (outside the factory).

```d2
vars: {d2-config: {layout-engine: elk}}
direction: right

session: "session on a device\nor an unattended job"
broker: "broker\nthe identity's app password"
ak: "Authentik\n<app>-exchange\nclient_credentials"
app: "<app> /mcp\nExchange.verified · requires()"

session -> broker: "headersHelper"
broker -> ak: "username + app password"
ak -> broker: "aud=<app>, entitlements"
session -> app: "Bearer"
app -> ak: "JWKS" {style.stroke-dash: 3}
```

**Choices.**

- **The exchange provider takes the grant, not a second provider.** The token needs this app's issuer and the `asker` mapping; `<app>-exchange` is identity.md's one sanctioned second provider. Authentik asks no client secret on this grant, only the identity's app password, so the app's secret stays the app's.
- **The mapping holds the grant to the sign-in application's policy.** A token exchange's subject token proves that application admitted the person; a client-credentials grant proves nothing of the kind, and the hidden application's own bindings need not match it. With the policy refused, the token carries no entitlements and `/mcp` refuses it (`admitted`).
- **An app password reaches what its identity reaches.** That is already so on every tier-1 app's REST surface (`intercept_header_auth`, `platform/authentication.md`), so `/mcp` gains parity, not reach. One per device, held by the broker alone, revoked per device.
- **Ten minutes, as a persona's.** The broker re-mints; Claude Code re-runs its `headersHelper` on a 401 (the broker's own record for the gateway bearer), unproven yet at this lifetime.
- **Rejected:** one person-token at the shared gateway client traded by each app (gate code in every app, and a bearer every gateway server sees, replayable to every app); interactive OAuth in the panel (no headless lane or clerk can complete it); Authentik's Actors acting for a person (RFC 8693 `act`), which need a subject token a session does not hold, and whose entitlements are their own bindings, not their owner's.

**Switch-over.** The shared actor stays beside the new path. An app refuses it by deleting `mcp-service` from its `actors.yaml` (the deployed copy where the stack mounts one), once each of its machine consumers asks as its own identity and is proven. A later release retires the userinfo path when no app lists a machine.

**Proven** live on atlas, 26/11/2026, Authentik 2026.8.6, read-only on the real `godswood` provider and users, the mapping evaluated unsaved by Authentik's own evaluator. On a token exchange the new mapping returned the live one's claims for all 104 provider-and-user pairs across the four exchange providers. On client credentials the operator carried `admin:write` and 43 entitlements; the second household member carried 40, exactly his without `admin` and `admin:write`; every one of the six holders kept theirs; `client_id` was `godswood` throughout. In a rolled-back transaction, an identity holding an entitlement but in no group the sign-in application binds carried none on client credentials, kept it on a token exchange, and carried it once added to a bound group. The grant itself (Authentik 2026.8.6 `ClientCredentialsTokenRequest`: an unexpired app password of an active user, the provider's application policy, the provider's own scope mappings) was read from source; its end-to-end drive is the first caller's adoption.

**Adopting it.** An estate re-runs the program for each app (step 2 above, unchanged inputs). Then, per caller: the identity, its app password minted transcript-clean into the broker (identity.md), its entitlements and a group the sign-in application binds; the broker's producer and the `.mcp.json` row; a drive test that the caller lists and calls only its tools; then the `actors.yaml` line goes.

## View as colleague

An admin previews the app as a colleague sees it, without a dummy account at the provider. The account menu's "View as colleague" lists the admin's own entitlements, all ticked; the ticked names are kept for that browser tab (sessionStorage) and sent on every `/api` request as `X-View-As`, pipe-delimited (empty keeps nothing).

- **The rule.** `get_identity` honours the header only when the names the proxy granted hold `admin` or `admin:write`. The effective entitlements are granted ∩ requested, so it only removes, and a non-admin's header is ignored. Every `/api` gate (`require_module`, `has_module`, `admitted`, a persona's list and chat) reads `Identity.entitlements`, so all of them see the narrowed set. `/api/users/me` adds `held` (the granted set) and `viewing_as`, so the banner's "Stop viewing as colleague" survives narrowing `admin` away.
- **What it cannot narrow.** The collections the library shows: the app exchanges the person's own token and the library cuts to that subject's grant. An admin viewing as a colleague still reads their own collections. `/mcp` and the exchange are untouched, so a persona's own tools run with the admin's real entitlements.
- **Requests that bypass the client.** `apiFetch` (`lib/api/client.ts`) is `fetch` plus the header while narrowing is on; the chat's streamed ask and the kit's settings page, report widget and alert bell take it as their `fetch`. A browser navigation (the artefact download link) cannot carry a header and is answered as the admin; a new bare `fetch` in the app passes `apiFetch`.

## Open

- **A call across estates** (an atlas app asking a titan service). Each estate's Authentik is its own issuer; not designed.
- **titan, mimir and CASPO's Authentik.** The program is the same everywhere; none has run it.
