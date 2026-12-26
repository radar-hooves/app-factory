# Changelog

All notable changes to this package are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/); versioning is CalVer (`YYYY.M.x`).

## [2026.12.4] - 2026-12-26

Need: an answer lists only the sources it cites (consumer: every app that places the chat). Passages retrieved before the turn were all listed under an answer that cited none.

### Changed

- **An answer that cites nothing draws no sources row**, settled or still arriving. `citedSources` returns an empty list instead of every passage. What the turn's own calls read (`ToolWords.source`) and web pages are listed as before.

### Consumer must change

Nothing; take `2026.12.4`. A host numbering its own pane off `citedSources` may now get an empty list.

## [2026.12.3] - 2026-12-26

Need: a reader checks a citation before opening its document (consumer: every app that places the chat).

### Added

- **A citation previews** on hover, keyboard focus (Tab) or a long press, from its `[n]` mark or its source row: the document's title, section and page, and the cited passage with the lines around it. Escape closes it; a click or tap opens the document as before. It reads the document once through `loadDocument`, and shows the citation's own snippet where there is none, the read fails or the passage is not in it.

### Consumer must change

Nothing; take `2026.12.3`. A host using `AgentTranscript` without `Conversation` gets no preview. New copy key: `sourcePage`.

## [2026.12.2] - 2026-12-24

Need: a web search step shows what it found (consumer: every stamped app with a chat persona). The search tool answers with its pages under `data`; the transcript read `results`, so the count and the page cards were missing.

### Changed

- **A web search step counts and lists the pages in the reply's `data`.** A search that failed says so, one that found nothing says 0 pages, and a reply of another shape is named as such on the row.

### Consumer must change

Nothing; take `2026.12.2`.

## [2026.12.1] - 2026-12-15

Need: validate saved data entry in shared kit forms (consumer: stamped apps, radar-hooves/master-project#567).

Validate answer annotations and conversation titles through Superforms. Optional validation callbacks preserve structured 422 field errors while existing boolean action callbacks remain supported.

Consumer must change: provide the Superforms and Formsnap peers when using these controls; pass the optional validation callback to Chat.rename/mark and preserve transport 422 details.

## [2026.11.2] - 2026-11-21

Need: every household app reads to the operator as AI-generated ("our icons are shit", 21/11/2026), because the kit wore shadcn's stock look, the one the AI app builders generate (radar-hooves/app-factory#171). Consumer: eight, relayed by master-project's orchestrator; every stamped app takes it by version bump.

### Changed

- **Its icons are the household set** (`@poodle64/ui/icons/<name>`). Peer `@poodle64/ui` `^2026.11.13` replaces peer `@lucide/svelte`. Consumer must change: an app on the factory already has `@poodle64/ui`; raise it to 2026.11.13.

## [2026.11.1] - 2026-11-02

Consumer: the whole app fleet (the weekly major-upgrade lane, app-factory#27).

### Changed

- **`isomorphic-dompurify` 4 is accepted** (peer `^3.23.0 || ^4.0.0`), tested on 4.6; the package's tests run on Vitest 5 and jsdom 30. Nothing a consumer imports changed.

## [2026.10.16] - 2026-10-30

Consumer: caspo (colleagues ask about their own pay, leave and medical; the operator ruled the app must say where questions go and how long they are kept).

### Added

- **`composerNotice`, one short app-supplied line under the composer.** Empty by default, and then nothing renders. It shows on every visit in the composer's own `copy` (an app passing `copy` to `Composer` adds the key), muted and centred under the box, docked or centred. `[text](/path)` and `[text](https://…)` render as links; any other address stays text. `data-testid="ds-lib-composer-notice"`.

## [2026.10.15] - 2026-10-29

Consumer: caspo (radar-hooves/caspo#180: colleagues ask about their own pay, leave and medical).

### Changed

- **Clearing past questions reads as the delete it is, and names how many.** `clearAll` is "Delete all"; `clearAllPrompt` is "Delete all {count} questions?" (the host fills `{count}`); the new `clearAllPromptOne` is "Delete your question?" for a single one; `clearAllDetail` ends "This can't be undone." A host that overrides these keys adds `clearAllPromptOne` and the `{count}` placeholder.

## [2026.10.14] - 2026-10-29

Consumer: caspo (colleague walk, 29/10/2026: an answer read "2 sources" while its citation panel read "Source 5 of 7").

### Fixed

- **The sources fold lists what the answer cites.** The `citations` frame carries every passage retrieved for the question; the fold counted and listed all of them, so an answer citing two read "7 sources". It now lists the sources the prose marks `[n]` or names in its own Sources block, under the numbers the prose uses; an answer that cites none by number still lists all. A host that numbers its own pane off the frame should number off the same cited set (`citedSources`, exported from `citations`).

## [2026.10.13] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: "Transparency on the front page does not work"). On Home the composer's collection picker opened over the cards, and their line-art drawings painted on top of it, cutting letters off its rows.

### Fixed

- **The collection picker draws in the top layer.** The popover, the phone sheet and its scrim are `popover="manual"` elements shown with `showPopover()`, placed against the window, so nothing a page paints later can cover them, whatever the composer sits inside. The surface is the package's popover surface (`--popover`, else `--ds-color-surface-3`), opaque. The open direction, up or down, is unchanged; a scroll of the page under the open picker puts it away.

## [2026.10.12] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: text that breaks or cuts for no reason). Every past-question row read "What is AIR 60…": its time and a permanent "···" menu took the row.

### Changed

- **A `ConversationList` row is its title.** The day headings (Today, Yesterday, Earlier) already date it, so its time is gone from the row and into its tooltip, which holds the full question and the date and time. The "···" menu sits over the row's edge and shows on hover and keyboard focus (and while open), always on touch (`@media (hover: none)`, where the title leaves room for it). The title takes the row's full width and wraps to two lines before it cuts, the full text in the tooltip.

## [2026.10.11] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: "filter by group and then pick a collection from within that", and long names still truncating).

### Changed

- **The collection picker is two steps, subject then collection** (the operator, 24/10/2026: "filter by group and then pick a collection from within that", and long names still truncating). A popover of about 44rem: a search field, subjects on the left each with its count, and on the right "All of <subject>" then its collections. Pointing at a subject browses it; only a row on the right, a loose collection or everything sets the scope and closes the picker. Typing replaces both panes with one list, each match with its subject under it. Under 48rem it is a bottom sheet, one step at a time, with a back control named for the subject. A list with no subjects stays one searchable list. Every name wraps, on the rows and on the chip: nothing in the picker truncates. Tab moves search, subjects, contents; the active row is lit only in the part holding focus. The trigger now has `aria-haspopup="dialog"`.
- Copy: `subjectsLabel`, `allOfSubject`, `subjectRow`, `inSubject`, `backToSubjects`.

## [2026.10.10] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: Past questions as a column, with Clear all at its foot).

### Added

- **A question narrows to a subject**: `ask()` sends `group` in either encoding, `Chat.ask` takes it as a fifth argument (`ask(question, kind, collection, files, group)`) and keeps it on the turn (`Turn.group`) for Ask again and an edit, and `StoredTurn.group` reads it back.
- **`ConversationList` groups under Today, Yesterday and Earlier and dates each row**: its time under the first two, its day under Earlier, with the year where it is not this one, by the reader's own clock.
- **`ConversationList` takes `oncollapse`**, for a host that keeps it as a column: its head is then New question and a fold, the title kept for a screen reader.
- Copy: `hidePastQuestions`, `showPastQuestions`, `today`, `yesterday`, `earlier`, `clearAll`, `clearAllPrompt`, `clearAllDetail`, `clearAllFailed`.
- **`ChatTransport.clear` and `Chat.clear()`**: every conversation with the persona the server lets go, then the list read again and a new conversation where the open one went; `Chat.clearable` says whether the routes offer it.

## [2026.10.9] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: the working words flashed "almost like a disco strobe", the search "was a static picture that didn't move", and "it needs to look and feel exactly like claude code, where you can actually see that something is going on"; a briefing written as a document could not be opened).

### Added

- **`Spinner`**: Claude Code's glyph, six shapes there and back at a steady 120 ms beat, changing shape and never brightness; one still shape under `prefers-reduced-motion`.
- **`activityNow(blocks, written, copy, { citations, retrieves, resumed })`**, from the new `./steps` export: the working line's verb. Before the first word, the app's search of its collections (`retrieves`), then the passages it found (`citations`), else starting; after it, the step under way, thinking, the answer being written, or working on it.
- **`AgentTranscript` and `Conversation` take `retrieves` and `onstop`**; `Conversation` hands `onstop` to the answer being written only.
- **`ToolWords.doing`**, the present-tense verb a row shows while its call runs; `describe()` gives one for every call it knows.
- **`ThinkingRow` takes `reading`**: open while the turn runs, folded once it settles, the reader's own choice held either way.
- **`ActivityGroup` takes `running`** (the turn has not settled), defaulting to `live`.
- Copy: `stop`, `nowStarting`, `nowPassages`, `nowPassage`, `nowAnswer`, `stepFoundOne`.

### Changed

- **`Working` is one line: the spinner, one plain verb (`label`, else `copy.working`), the seconds, and Stop when given `onstop`.** The words never change on a timer. `ChatCopy.working` is one string, not a list to cycle; a host that overrode it with a list passes one string.
- **`AgentTranscript` draws the working line at the foot of the turn while it runs**, under the steps and the answer streaming beneath them, not only before the first block. A host `working` snippet still stands in for it before anything has shown.
- **While the turn runs, its steps are rows, one each as it starts**: the one under way turns the spinner in place of its icon and says what it is doing ("Searching the library for …"), turning to what it did and what it found when the result comes. Settled, they fold behind the one sentence as before. The live group has no head line; the working line says what is happening now.
- **A library search counts passages** ("8 passages", "1 passage"), from the library's `chunks` as well as `hits` and `results`; its row reads the library's `search_query` argument as well as `query`.
- **A library document read is named by its title**, from `document_title`, `title` or the page's first heading, read off the text so a conversation's cut-short copy of the result still names it.
- **"N lines" sits only under a `Read`, `Grep` or `Bash` step**, never under a library, web or write call answering in one line of JSON.
- **A row names what its call works on while the rest of its input still streams**: a Write's file from its `file_path`, a search's query, from the string fields already complete, so a ten-second Write reads "Writing ghost-bat-minute.md" rather than a bare "Wrote".
- **A briefing the persona wrote as a document is that document.** `AgentTranscript` shows the prose and the document's card, never the briefing card over the sentence that says it was written; `Conversation` opens the newest version in the column on settle, not the prose.

### Fixed

- **The composer's controls are one row at every width**: the scope picker's words ellipse before Send leaves the right-hand end of the box. On a phone the row wrapped and Send landed at the bottom-left.

- **`ActivityGroup`'s declaration exports the component.** It shared a name with the `ActivityGroup` type, and `svelte-package` emitted a default export a consumer could not render.

### Removed

- The pulse on `Working`'s dot and on a running `ToolRow`'s icon (opacity animation), and `ActivityGroup`'s live head line.

## [2026.10.8] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: "we don't need the second supporting line... most names are too long... search by groups of collections, and then allow selection of a whole group or just one collection").

### Added

- **`CollectionChoice` takes `shortTitle` and `group` (`{ name, title }`), both optional.** `shortTitle` is the row's label where present, else the title. When any choice has a `group`, the picker lists them under group headings in order of first appearance (choices with none follow), and each heading is itself a row that picks all of that group.
- **`Composer` takes `group` and `ongroup`.** A pick calls both `oncollection` and `ongroup`, one with the value and the other with `undefined` (both `undefined` for all of them), so a host's two values never disagree; a host that never groups reads `oncollection` as before. `collection` and `group` are never both set.

### Changed

- **A row is one line: its label, with the full title as its tooltip.** The description line is gone, and `description` is no longer a field of `CollectionChoice`.
- **Search matches the short title, the full title, the name and the group title.** A group whose own title matches keeps all its collections; otherwise only the matching ones show under it.

## [2026.10.7] - 2026-10-23

Consumer: caspo, caspo-67.

### Added

- **`Conversation` and `AgentTranscript` take a `working` snippet**, drawn in place of the "working" line before an answer shows anything; it is given the line's `label` and `since`.

### Changed

- **`Chat.ask` takes the files as a fourth argument**, so a question handed over from another page goes out with its attachments at once.
- **The composer rests at three lines** of 1.125rem text with 44px controls and a 0.875rem scope label.
- **The scope control** reads as the composer's own, beside attach and send.
- **A handed question that is refused or not sent** (the server's 429 or 409, or the page busy or the allowance spent) goes back into the box with its files, as a typed one does.

## [2026.10.6] - 2026-10-23

Consumer: caspo, radar-hooves/caspo#196.

### Changed

- **`defaultVisuals.chart` replaces `vega-lite`**: a `chart` block is `{title, type: bar | line | area, x, y: [fields], data}`, drawn with LayerChart 2.6.0 in `--chart-1` to `--chart-5` and fetched only when an answer carries one. `vega`, `vega-lite` and `vega-embed` are no longer dependencies. An app that lists `vega-lite` in `chat.yaml` lists `chart`.

## [2026.10.3] - 2026-10-19

Consumer: caspo, radar-hooves/caspo#177.

### Changed

- **The scope statement is one quiet line**: a muted label and chevron with no border or ground, the statement under it in the same ink when opened, and folded wherever `Conversation` renders it.
- **Links read the accent ink**: the answer's links and the fair-use notice's read `var(--ds-color-primary-ink, var(--ds-color-primary))`, so an app whose accent fails as text fixes them with the one token `@poodle64/ui` 2026.10.22 reads.

## [2026.10.2] - 2026-10-19

A calmer chat, like ChatGPT's and Claude's (consumer: caspo, radar-hooves/caspo#177).

### Changed

- **`Conversation` centres the opening and the composer on an empty chat**, with the examples, the folded scope statement and `lead` under the composer, and docks the composer at the foot from the first turn; it is one element in both, so a draft or an attachment survives. `toolbar` is a new snippet above the transcript, outside its scroll. `reopening` keeps a conversation being read back docked and silent, and a running surface with no turns waits docked too. The transcript fades at its edges in place of the composer's rule.
- **`Composer`'s collection picker is one control**: a button naming the choice, opening a WAI-ARIA listbox (searchable from eight choices), each collection by its title over its description. A host's test that queried the `group` "Where … looks" and its `aria-pressed` chips queries the button `Where … looks: <choice>` and its listbox instead. New copy: `findCollection`, `noCollectionMatch`. The keyboard lift is measured from the box's own layout.
- **`AgentTranscript`'s answer is prose in no box**, and its question a quiet `surface-2` bubble rather than the brand fill; `SourceList` lists under one hairline, not a box per row.
- **`ConversationList` takes `onclose`** for a host that lays it over the page, with copy `closePastQuestions`.

## [2026.10.1] - 2026-10-19

### Changed

- **The collection chip shows a title, never a retrieval summary** (consumer: caspo, master-project#380). `CollectionChoice` is `{ name, title?, description? }`: the chip reads `title`, else the name made readable (`defence-housing` is "Defence housing"), with `description` as its hover. `summary` is gone from the type, since it is filing history. The template's `CollectionRead` and `Collection` follow, and `agent_common.Collection` gains `title` and `description`, read from the library's caller API once its client carries them.

## [2026.10.0] - 2026-10-18

Chat with a persona over collections. Need: master for caspo, godswood, eight
and pebblestone, master-project#380. The npm name stays `@poodle64/librarian`.

### Changed

- **`RoomTransport` is `ChatTransport`**, `LibrarianCopy` is `ChatCopy`, and
  every word a person sees says persona and collection, never room, reading
  room or shelf. The default persona name is a neutral "Assistant", not one
  app's. A consumer renames the two type imports.
- **`client.ask()` takes `collection?: string`**, sent as JSON `collection` and
  as the multipart field `collection`, in place of `collections` and `subtree`.
  `endpoint` is required: the persona's `/api/agent/{persona}/ask`. A consumer
  passes `collection` and an `endpoint`, and drops `subtree`.
- **`Chat.ask(question?, kind?, collection?)`**, `AskRequest.collection`,
  `Turn.collection` and `StoredTurn.collection` carry the narrowed collection;
  `again()` asks the same one.
- **The synthesised stream failure is `agent_error`**, once `library_error`
  (`status`, `dropped` as before): a refusal (404, 409, 429, 503), a stream
  that would not open, one that died. A host that matched the old type matches
  the new one, and the app's own error frame must carry the same type.
- **`Composer`'s scope chips are the collection picker**: `collections`
  (`{ name, summary }[]`), `collection` (the chosen name; undefined is all) and
  `oncollection(name | undefined)`, from two collections up, each shown by its
  summary and "All your collections", never by its name. `Scope`,
  `documentName`, `collectionName`, `scope` and `onscope` are gone.
  `CollectionChoice` is exported from `./composer`.
- **`outcomeLine(outcome, formatCost?)`**: the duration, then the host's priced
  cost when it can price one.

### Removed

- **Depth**: `Depth`, `client.ask()`'s `depth`, `Chat.ask`'s depth argument,
  `Turn.depth`, `StoredTurn.depth`, `Composer`'s `depth` switch and its
  `depth*` copy. A consumer drops `bind:depth`.
- **Frames no sender emits**: `queued` (`isQueued`, `QueuedEvent`,
  `Chat.waiting`, the `waiting` props, `copy.waiting`) and `suggestions`
  (`Transcript.suggestions`, `Turn.suggestions`, the follow-up chips,
  `onsuggest`, `copy.suggestions`). `citations` folds as before.
- **`./history`** (`createHistory`, `titleFrom`): the browser-held conversation
  list, which no page read.

## [2026.9.28] - 2026-10-12

### Added

- **Markdown headings follow `--ds-font-display-transform` and `--ds-font-display-tracking`** (design-tokens README), the same palette seam `@poodle64/ui` 2026.10.12 reads. Unset, they inherit as before. Need: caspo (the CASPO app session), 12/10/2026.

## [2026.9.27] - 2026-10-01

Sharing an answer. Need: `radar-hooves/cadmus (Nightjar), 30/09/2026`.

### Added

- **Share, in the answer footer**: `Conversation`'s `onshare(turn, share)`,
  over `Chat.share(turn, share)` and an optional `RoomTransport.share(id,
  turn, share)` that resolves to where the answer is read while shared.
  Every settled answer offers Share, which copies the link; a shared one
  offers Copy link and Stop sharing, and says who can open it. Without
  `onshare` nothing about sharing renders. `StoredTurn.shared` and
  `Turn.shared` carry the address back on a reopened conversation.
  `AnswerShare` (`./answer-share`) is the control itself, for a host's own
  turn to place as it places `AnswerMark`.
- **`storedTurn` is exported from `./chat`**: `Conversation` given one, with
  no handlers and no composer, is the read-only view of a shared answer.

### Changed

- **The answer footer's actions are 44 px tall**, a thumb's target on a
  phone.

## [2026.9.26] - 2026-09-30

Quick or Thorough, and what it cost. Need: `radar-hooves/cadmus (Nightjar),
30/09/2026`.

### Added

- **A turn's `depth`**: `Composer`'s optional, bindable `depth` (`'quick' |
  'thorough'`) renders the two-way switch, always enabled once a host binds
  it, never disabled or hidden. `Chat.ask(question,
  kind, depth)` sends it as `client.ask()`'s `depth`, `StoredTurn.depth` reads
  it back, and `again()` keeps it, the same shape as `kind`.
- **The answer footer's cost line**: `AgentTranscript`/`Conversation` take a
  turn's `depth` and a host's `formatCost(usd) => string`, and fold both into
  the line that already showed the duration (`Quick · 56 s · about A$0.34`).
  Absent depth, the line is unchanged; absent `formatCost`, or a zero cost, it
  shows depth and duration only. The package prices nothing itself.
- **`Composer`'s long-conversation banner**: past `turnLimit` turns (8 by
  default), a quiet line above the box offers "New question", since a
  follow-up re-reads the whole conversation and each one costs more than
  the last.
  Needs both `turnCount` and `onnewquestion`; without either, nothing renders.

## [2026.9.25] - 2026-09-30

### Fixed

- **Send is never under the shell's report button.** `Conversation` sets
  `--ds-report-clearance` while a composer is mounted; needs `@poodle64/ui`
  2026.9.23 for the button to honour it (app-factory#15). Need:
  `radar-hooves/cadmus (Nightjar), 30/09/2026`.

## [2026.9.24] - 2026-09-30

What a stamped room page needs to present an answer and a room's home in an
app's own way. Need: `radar-hooves/cadmus (Nightjar), 30/09/2026`,
app-factory#12.

### Added

- **`Conversation`'s `turn` snippet**, given each turn's `AgentTranscriptProps`
  (now exported from `./agent-transcript`) in place of `AgentTranscript`: a
  host presents an answer its own way (its prose, its citation marks, its
  links), or renders `AgentTranscript` inside its own to add to it.
- **`Conversation`'s `lead` snippet**, inside the scroll under the opening and
  the scope, so what a host shows before a question scrolls with the
  conversation instead of taking its height on a phone.
- **A turn's `kind`**: `Chat.ask(question, kind)` sends it as `client.ask()`'s
  `kind`, `StoredTurn.kind` reads it back, `again()` keeps it, and
  `ChatOptions.artefact(kind)` names what such a turn opens, so a briefing is
  carded and opens in the column on a live turn and a reopened one alike.

## [2026.9.23] - 2026-09-30

### Fixed

- **A short question sits on one line.** The asker's row (`.ds-lib-ask`) took its width from its bubble, so the bubble's `max-width: 85%` resolved against its own text and even "One more?" wrapped. The row now spans the transcript, and a question wraps only past 85% of it. Need: `radar-hooves/cadmus (Nightjar), 30/09/2026`.

## [2026.9.22] - 2026-09-30

The generic chat product every app's room page is built from. Need:
`radar-hooves/cadmus (Nightjar), 30/09/2026`, step 3 of the factory's rooms
design (full-stack-app-template `docs/design/agent-console.md`, cadde625).
Generalised from cadmus's room page, `PastQuestions`, `AnswerFeedback` and
`FairUseNotice`, and godswood's `reader-watch.svelte.ts`.

### Added

- **`./chat`**: `Chat`, the page's controller. `open`, `ask`, `stop`,
  `again`, `new`; `turns`, `running`, `answering`, `waiting`, `quota`,
  `conversationId`, with `draft` and `files` for the composer and the
  conversation list's `list`, `rename`, `remove`, `download` and `mark`.
  It works over a `RoomTransport` (the stamped slice's routes, whose bodies
  are its types) or a `JobTransport` (a job's watch, message and stop). A
  turn outlives the page: a conversation reopened mid-answer shows its
  question still being answered, clocked from `answering_since`, and is read
  again until it settles; a stream that drops under a named conversation is
  read rather than failed; stop is a request to the server, held until the
  agent names a new conversation. A 429 puts the words back in the box, a
  409 shows the conversation still answering. `open` and `new` are safe to
  call from an effect that follows the address.
- **`./conversation-list`**: past conversations newest first; reopen (a
  link, with `href`), rename in place, download, delete after asking, new.
  A conversation still being answered carries a live dot.
- **`./answer-mark`**, rendered by `AgentTranscript` in the last answer's
  action row only when the host passes `onmark`: helpful or not, then an
  optional note. A verdict not recorded is taken back and says so; a note
  not recorded keeps its box.
- **`./fair-use-notice`**: a quiet count while questions are left, a notice
  with `support_url` once there are none, nothing for `exempt` or a `limit`
  of 0.
- **Waiting and still answering**: `Conversation`'s `waiting` ("Milton is
  answering another question first", on the library's `queued` frame) and
  `answering` ("Milton is still answering"), beside the working clock.
  `Working` takes `since`, so a clock counts from when an answer began.
- **`QueuedEvent` and `isQueued()`** in `./client`: the library's `queued`
  frame, `message` its own sentence as a plain string. `AgentEvent.message`
  is Claude Code's message (`AgentMessage`) or that sentence. `waiting` is
  set by the frame's type alone and ends when the agent starts, not on any
  other frame.
- `copy`: the words for all of the above, and `fill()` for the counted ones.
- The lab gains `waiting`, `answering`, `mark`, `fair-use`, `limit` and
  `past`, and `room`, where `Chat` drives the components over a fake of the
  routes; the grid asserts each, and drives `room` through an ask that waits,
  a mark, a stop, a reopen mid-answer, a rename and a delete.

### Changed

- **`library_error` says what it knows.** A route that refused carries its
  `status`; a stream that opened and died carries `dropped: true`.
- **A question stopped before a word came** says "Stopped before an answer
  came." and offers "Ask again", where it showed a blank card with nothing
  to do (`copy.noAnswer`).

## [2026.9.21] - 2026-09-29

A run that hands in its answer under a JSON schema. Found by godswood
(`radar-hooves/godswood#839`) driving 2026.9.19 with a real two-run session
recorded from Claude Code 2.1.283 under `--json-schema`; that recording is
now this package's `schema-session` fixture.

### Fixed

- **The words before a structured answer folded away as narration.** A run
  under a schema ends by calling the CLI's own `StructuredOutput` tool, and
  `segment()` counted it as a call still to come. That call hands in the
  answer; it is no longer a step of the work, a row, a count, or something
  `readFrom()` lists as read, and the prose before it stays the answer.
- **A run that said nothing never settled.** A turn settled only on prose or
  a failure, so a run whose calls were a Read and the handing-in showed no
  card for its artefact and no actions. A turn whose run ended (it has an
  outcome) is settled whatever it said.
- **A nudge the CLI sends its own model** (`isSynthetic`,
  "[structured-output-enforce] …") never opens a turn in a `Session`, even
  after a run settles. Mid-run it was already dropped.
- The lab gains `job-schema`, folded from that recording, and the grid
  asserts both runs card what they handed in, the second keeps its words,
  and neither the nudge nor the handing-in shows.

## [2026.9.20] - 2026-09-29

Saying something to a session while it works. Asked for by godswood
(`radar-hooves/godswood#839`), whose operator messages a running job as well
as stopping it; the factory's message route writes a message sent mid-run
onto the running process.

### Added

- **`Composer`'s `sendWhileRunning`**: while `running`, the box stays open and
  Send sits beside Stop, by button or Enter. Words only: the paperclip still
  waits for the run. Without it a chat keeps waiting for its answer, as
  before.
- The lab's `job-live` takes a message mid-run, and the grid asserts the box
  is open, sending clears it, and Stop stays.

### Changed

- **Focus comes back to the box only if it had been disabled.** A box that
  stayed open while a run worked no longer pulls the reader back from
  wherever they went when the run finishes.

## [2026.9.19] - 2026-09-29

A session somebody else started, read as a conversation. Asked for by
godswood (`radar-hooves/godswood#839`), whose document-reading persona runs
as an app-started job on the factory's agent slice (factory v2026.9.39).

### Added

- **`watch()`** in `./client`: GETs a session's stream with `ask()`'s frames
  and its never-throw contract. A clean close with no `result` is a stopped
  run or a session between runs, not a failure.
- **`Session`** in `./session`: folds a whole stream into `Turn[]`. A user
  frame the CLI replays (`--replay-user-messages`) opens a turn on the
  reader's side, the run after it folds in, its `result` settles it, and
  `working` says the last run is open. A run whose prompt was never echoed
  still gets a turn of its own, and a watch that breaks between runs leaves
  every settled answer as it was. Events are deduped by `uuid`, and a frame
  the server adds without one by the event it follows, so opening a watch
  again folds only what is new.
- **`DescribeTool`**: a host's words for its persona's tools. `ToolWords`
  carries the row (`verb`, `object`, `detail`), the activity line's count
  (`tally`), how a run of identical calls is counted (`repeat`) and what the
  call read (`source`), which lists under the answer and opens through
  `oncite`, with no trust mark. `undefined` leaves a call to `describe()`.
- **`Turn.artefact`** (`{ title, summary, isAnswer }`): a card in the host's
  words under the answer's prose once the turn settles, with "Open" and
  "Showing" (`copy.openArtefact`, `copy.showingArtefact`). `isAnswer` is an
  artefact that IS the prose, which it replaces as `kind: 'artefact'` did.
- **`Conversation`**: `onopenartefact(turn)` and `showing` hand artefacts to a
  host's own column; `oncite` hands every citation tap to a host's own
  viewer; `describeTool` reaches every turn.
- **`Composer`**: `scope` and `onscope` are optional, and `note` is one quiet
  line where a scope choice would sit.
- **`Outcome.structuredOutput`**: what a run returned under `--json-schema`.
- Three job states in the lab and the screenshot grid (`job`, `job-showing`,
  `job-live`), folded from a stream captured from the real CLI, with
  assertions that the artefact and a page it read open in the host's
  columns and never in a pane of the package's.

### Changed

- **`Turn.kind` and `Turn.title` are gone**: a briefing is
  `artefact: { title, isAnswer: true }`. The card and `ArtefactPane` no
  longer say "Briefing doc" or count sources; `summary` is the host's.
- **`describe()` returns `ToolWords`**, its "N lines" sub-line now its
  `detail`; `ActivityGroup` counts `tallies` in the order each first
  appeared, in place of `searches`, `documents` and `collections`.
- **`@poodle64/ui` is no longer a dependency.** Its one use, `Panel` under
  the artefact card, is replaced by the package's own CSS like every other
  transcript element.

### Fixed

- **A job's answer rendered nothing.** The fold read only token deltas and
  skipped whole `assistant` messages, which are all a stream without
  `--include-partial-messages` carries. It now reads either, and prints each
  block once when a stream carries both. Measured on Claude Code 2.1.283:
  one whole block per event, every one with `stop_reason: null`.
- **A result could land under the wrong call.** Two calls made at once are
  both emitted before either result; the fold pinned each result on the
  latest open call, so the first page's text sat under the second page's
  row. Results are matched by `tool_use_id`.
- **The surface pushed the page sideways inside a row.** A host that sets
  `Conversation` beside columns of its own made it a flex item whose minimum
  width was its widest table; it now shrinks.
- **"Answered without a source" can be switched off** (`notHeld: ''`) for a
  persona that answers from no shelf.

## [2026.9.16] - 2026-09-16

Two edges on `ask()`, from the fresh-context review of 2026.9.15.

### Fixed

- **A last frame sent without its blank line is read.** The reader parsed a
  frame only on the `\n\n` that separates two of them, so a server that
  closed cleanly straight after its final `data:` line lost that frame — and
  the final frame is the terminal `result`, carrying the duration and the
  sources. The turn then wore the unreachable line under a complete answer,
  because nothing terminal had arrived.
- **A route that declares no content type is read anyway.** The content-type
  check refuses a response that DECLARES something other than an event stream
  (the login page an expired session redirects to), and reads one that
  declares nothing: a proxy that drops the header is still streaming, and
  refusing it would be this layer breaking a working consumer over a header.
  The comparison is case-folded.

## [2026.9.15] - 2026-09-16

The consuming app's persona is the whole voice, the transcript reads as a
chat, and a failed stream says so (`radar-hooves/design-system#35`, from
Pebblestone's agent console, the director watching a portal drive 16/09/2026).

### Fixed

- **The package's look no longer depends on the consumer's Tailwind config.**
  Every component now carries its own CSS, written against the `--ds-*`
  tokens and compiled by whatever bundler the app already runs. Pebblestone's
  `app.css` has an `@source` line for `@poodle64/ui` and never had one for
  this package, so NONE of its utilities compiled there: no per-turn cards,
  no role distinction, unstyled tables, and `max-w-[46rem]` resolving to
  `max-width: none` — a transcript measured 2302px wide. There was no build
  error, no lint hit and no failing test, and there could not be. The reading
  column's measure is now `--ds-lib-measure` (default `46rem`) in this
  package's own stylesheet, and the console's `app.css` has had its scan line
  REMOVED so the screenshot grid is taken in a consumer that compiles none of
  these classes.
- **A failed stream leaves Send disabled no longer.** `ask()` never throws:
  a `fetch` the browser blocks on CORS after an expired session redirects it,
  a 200 that is a login page rather than an event stream, a connection that
  dies mid-answer and a stream that ends with no terminal frame all yield one
  `library_error` and finish the iteration, which is what runs the host's
  `finally` and re-enables its composer. The turn shows the unreachable line
  and offers "Ask again". An abort the reader asked for stays silent.
- **No string in this package names a persona.** `working.svelte` hardcoded
  "Milton is looking" / "Milton is reading" and rendered with no props;
  `notHeld` and `answerFailed` named him in plain text; only `unreachable`
  was ever composed. Penny told Pebblestone's director "Milton is looking" on
  every question she was asked, and said Milton had answered without a source
  on nearly every answer.

### Added

- **`copyFor(name)` and `personaName(name)`** in `@poodle64/librarian/copy`.
  `LibrarianCopy` gains `welcome`, `askPlaceholder`, `answeringPlaceholder`,
  `working` (the cycling words) and `conversationLabel`, so the persona's name
  reaches every sentence the package renders. `resolveCopy(overrides, name)`
  takes the name too; a host's explicit override still wins. The copy is
  pronoun-free: the persona is whoever the app says it is, and a sentence that
  guesses is wrong for half of them.
- **A display name from a slug.** `name="penny"` renders "Penny",
  `chief-engineer` renders "Chief Engineer", and a name with any capital in it
  is left exactly as the host wrote it. The consuming app passes
  `page.params.persona`, which is the slug.
- **A transcript that reads as a chat.** Each turn is the reader's bubble
  against the trailing edge and a bounded answer card under it, signed with
  the persona's name, its avatar initial and the time; markdown tables gained
  zebra striping; a caret blinks at the end of the streaming text; and the
  composer sits on the app's own background behind a hairline, off the scroll
  area.
- **`Turn.at`** (epoch ms), rendered as a clock time distinct from the
  duration badge. A host that persists conversations supplies it; one that
  does not gets a stamp when the turn first appears, and a turn already on
  screen at mount shows none rather than claiming it was asked today.
- **`Outcome.unreachable`**, the fact behind the unreachable sentence.
  `client.ts` has no persona to name, so it reports the failure and the
  rendering layer says it in the right voice — replacing the sentinel that
  compared `outcome.error` against `DEFAULT_COPY.unreachable` verbatim.
- **`SourceList`** (`@poodle64/librarian/source-list`), the source rows the
  transcript and the artefact pane had each been rendering for themselves.
- Two more lab states, `chat` (three settled turns) and `persona` (the same
  surface answering as Penny), photographed like the rest.

## [2026.9.14] - 2026-09-13

A second persona needs the same surface (`radar-hooves/library#133`, dispatched
from pebblestone's night-shift session, `pebblestone#784`):
pebblestone's boardroom renders "Conversation with Milton" for Penny.

### Added

- **`name` on `Composer` and `Conversation`**, default `'Milton'`: every label
  that names the librarian takes it — the composer placeholder in both states
  (`Ask {name}…`, `{name} is answering…`), the conversation's aria-label
  (`Conversation with {name}`), the `welcome` default, and the unreachable
  alert. The library's own console passes nothing and keeps rendering Milton
  unchanged. `LibrarianCopy.unreachable` is the new copy key behind the last
  one — `client.ts`'s stream layer has no `name` to compose with, so
  `Conversation` swaps its own default text in wherever the stream's own
  default comes back verbatim, and a host's explicit `copy.unreachable` still
  wins over the name-composed one.

## [2026.9.11] - 2026-09-11

Milton's between-tool narration was rendering as the answer
(`radar-hooves/cadmus#114`). Measured on production 11/09/2026, cadmus
2026.9.13 on @poodle64/librarian 2026.9.10.

### Fixed

- **Narration read as answer prose, unfolded, at the top of every answer.**
  The caller stream carries no `thinking` content blocks at all, so "Let me
  also check if there's any provision for cashing out while still serving, to
  be thorough" arrives as an ordinary `text` block — identical to the answer
  in every way except POSITION. `segment()` pushed every text block as prose
  and closed the activity group under it, so a reader got Milton's working-out
  as his first paragraph and a second activity line beneath it. It now reads
  the position: a text block with any tool call still to come in the turn is
  narration and folds into the activity group as a thinking-shaped row, folded
  by default exactly as a real `thinking` block is; the run of text after the
  LAST tool call is the answer. `hasAnswer`, the copied answer, the citation
  markers and the "he answered without a source" line all follow it, because
  all four read the segmented text and narration is no longer among it.

  While a turn streams the judgement is provisional and deliberately so: a
  text block that is currently last IS the answer as far as anything can know
  and renders as prose, and the tool call that arrives after it re-homes it
  into the group — which keeps the key it already had, so a disclosure the
  reader opened does not re-mount. Nothing holds state to do that; `segment()`
  is pure and re-derived on every event.

  The cost is an answer Milton interrupts to go back to the shelf: its first
  half folds away. That trade is taken knowingly — position is the only signal
  the stream gives, and a rule read off the prose itself would be
  unexplainable the first time it misfired.

### Changed

- `ActivityStep.block` widens from `ToolBlock | ThinkingBlock` to `Block`, and
  `ThinkingRow` takes a `TextBlock` as well as a `ThinkingBlock`. Both render
  the same row and say the same word: to a reader they are the same thing —
  what Milton was working through, not what he concluded.
- The `narration` state joins the screenshot grid (eleven states now), shot
  with the activity line and the narration row open, because a fold
  photographs as an absence. The driver asserts at every width and both themes
  that the sentence is nowhere in the transcript before that click.

## [2026.9.10] - 2026-09-11

Two defects a fresh-context review found in 2026.9.9; use this one.

### Fixed

- **A run that ended in error was rendering as a clean, complete answer.** Two
  different failures reach a turn and only one of them carries a message: a
  stream that never opened sets `error`, while a run that opened and then
  failed sets `is_error` on its terminal frame and says nothing at all (Claude
  Code's own `error_max_turns` and `error_during_execution` are exactly that
  shape). Reading only `error` gave that second kind no banner, a duration
  badge as though it had finished, and — worst — the new "he answered without a
  source" line, which is a claim about the shelf made off a run that never
  finished looking. All three now read the failure, and a run that failed
  silently says so in the package's own words (`answerFailed`).
- **`formatVerified` accepted a day its month never had**, so a `2026-04-31`
  would have printed "31 Apr 2026". Round-tripped through `Date.UTC` rather
  than bounds-checked against 31.

## [2026.9.9] - 2026-09-10

What a colleague needs to judge an answer, rather than take it on trust
(`radar-hooves/cadmus#114`, the "trust marks and scope statements" and
"follow-up suggestions" lanes). The library released 2026.9.32 carrying the two
frames this reads.

### Added

- **The trust mark.** `Citation.verified_at` — the date the last recheck found
  the document unchanged at its publisher, resolved by the library from its own
  catalogue and never from what the model wrote. The source list and
  `DocumentPane` both render it in words: **verified 23 Jun 2026** or **not
  verified**, in the same muted register as the section beside it. Not red: an
  unverified source is not an error, and dressing it as one would have a
  colleague discount a document that is simply new. A citation DERIVED from a
  "## Sources" block carries no mark at all, because there is no catalogued
  document behind it and "not verified" would be a claim about a record nothing
  here ever read. The date is read off the string rather than through `Date`,
  which would show every reader west of Greenwich the day before.
- **A "not held" line** under an answer that settled having cited nothing:
  "Milton answered this one without a source. He may not hold a document that
  covers it." Gated on the turn's own `outcome`, not merely an empty citation
  list — a turn read back out of `createHistory()` has no citations because
  history stores none, and an answer that cited three documents would otherwise
  come back labelled as holding nothing.
- **`ScopeStatement`** (`@poodle64/librarian/scope-statement`), reached through
  `Conversation`'s `scope` prop: what this room answers from and what it does
  not hold, in the host's own words. It leads while the surface is empty and
  folds to one line as soon as there is a conversation over it — a boundary a
  reader has already read is a banner in the way — and that line reopens it.
- **Follow-up chips** from the library's `suggestions` frame
  (`Transcript.suggestions`, `Turn.suggestions`), offered under the last answer
  and asked through `onsuggest`. Clicking one takes the whole row with it: the
  moment between the click and the new turn arriving is long enough to ask a
  second question by mistake. Without an `onsuggest` handler they do not render
  at all.
- **`@poodle64/librarian/copy`**: every user-visible string this package
  renders, in one module, with `resolveCopy()` merging a host's partial over
  it. A key passed as `undefined` is dropped rather than spread, which is the
  shape a host produces from state that has not loaded yet.
- Two more lab states (`sources`, `not-held`) and two more assertions in
  `scripts/screenshots.mjs`: that the scope statement folds and reopens from
  the keyboard at 390, and that a used follow-up row stops offering its other
  questions.

### Changed

- `AgentEvent.items` is `Citation[] | string[]` — the library's two trailing
  frames share the key and not the shape, so `Transcript.apply` keeps only what
  each frame's own shape admits.

## [2026.9.8] - 2026-09-10

The colleague-facing bar for Ask Milton (`radar-hooves/cadmus#113`): nothing
missing and nothing odd to someone who uses Claude.ai or ChatGPT every day.
2026.9.7 is the same work with four defects a fresh-context review then found;
use this one.

### Added

- **`Conversation`** (`@poodle64/librarian/conversation`) owns the scroll
  container, and that is why it exists: follow-scroll, the jump-to-latest pill
  and a source pane that narrows the transcript rather than covering it are one
  question — where the overflow lives — and three hosts answering it separately
  is three answers. It also renders the empty state (a welcome and up to three
  example questions as pills) and takes the composer as a snippet, so the pane
  narrows that too.
- **`FollowScroll`** (`@poodle64/librarian/follow-scroll`): follows the stream
  until the reader scrolls up, then stops until they come back to the bottom or
  ask something new. Growing content moves the bottom away from a parked reader
  without moving their `scrollTop`, so direction — not distance — is what says
  who moved.
- **Citations** (`@poodle64/librarian/citations`): inline `[n]` markers become
  chips, marked over the rendered DOM rather than the markdown string, so a
  `[3]` inside a code fence or a link label is not one. A Sources list sits
  under the answer. Fed by the library's `citations` frame
  (`Transcript.citations`), and until that ships everywhere, DERIVED from a
  trailing "## Sources" block — those chips render and read, and are inert,
  because a title and a section are not an id.
- **`DocumentPane`** (`@poodle64/librarian/document-pane`): the cited document
  open at the cited section, as a resizable ~40% column at `lg` and a bottom
  sheet below it, one element and one class list. Reads through a host-supplied
  `loadDocument(document_id)`, because the library's document read is
  authenticated and a package that called it directly would be reaching past
  the app's own proxy.
- **Attachments** (`@poodle64/librarian/attachments`): a paperclip taking PNG,
  JPEG, WebP, PDF, DOCX, plain text and markdown, ten files of 20 MB, as chips
  with name, size and remove. `ask()` posts multipart (`question`, `resume`,
  `collections[]`, `files[]`) whenever files are present and JSON when they are
  not.
- **`readerQuestion()`**: strips the system preamble a host prepends (cadmus
  sends `{room.preamble}\n\n{question}`) before the question renders. The last
  paragraph is never dropped, so "You are wrong about the leave rule" still
  shows.
- **The state lab and its screenshot grid**: `packages/console/src/routes/librarian`
  renders eight states from fixtures; `scripts/screenshots.mjs` photographs them
  at 390/768/1440 in both themes into `docs/design/screenshots/`, and asserts what a
  screenshot cannot — nothing scrolls sideways at any width, and the source pane
  opens from the keyboard, resizes, and returns focus to the chip on close.

### Changed

- Answers sit at a 72ch reading measure; the leading status dot is gone.
- Activity is ONE quiet line in every state — "Working…" while it runs, a count
  of what was done once it settles — with the steps behind a disclosure. It was
  a live stack of rows, which is the running "let me check…" commentary Milton
  is under instruction never to write.
- The composer grows to six lines then scrolls, disables itself while streaming
  with a Stop button in place of Send, and rises above a phone keyboard using
  `visualViewport` with safe-area padding. Focus returns to it when the answer
  finishes: a disabled element cannot hold focus, so the transition out of
  `running` is the hook, not the send.
- Copy and "Ask again" on a settled answer; "Ask again" alone on a failed one,
  which is the only thing a reader wants from one.

### Fixed

- An answer arriving as SEVERAL text blocks with a tool call between them — the
  ordinary shape of Milton going back to the shelf mid-answer — printed every
  earlier block twice: the Sources block was lifted off the joined text and the
  result substituted back into the last block.
- `splitSources()` cut from the "## Sources" heading to the end of the string,
  dropping anything written after the source list. It runs to the next heading
  and keeps the tail.
- `citationMarkers()` lost the first of an adjacent pair (`[1][2]`), because a
  lookahead rejected `[1]` and `matchAll` resumes after a failed attempt rather
  than backtracking — so `1` rendered as dead text beside a live `2`.
- The transcript is a polite live region whose subtree is REPLACED on every
  token rather than appended to, handing a screen reader the whole answer again
  dozens of times a second. `aria-busy` while streaming holds the announcement
  until the answer has arrived.
- The source pane was not resizable at all: the drag handle is absolutely
  positioned inside a pane that was `lg:static`, so it had no positioned
  ancestor and landed against something else entirely.
- Three `$effect`s read and wrote one piece of `$state`, which Svelte stops with
  `effect_update_depth_exceeded` — the citation pane never opened.

## [2026.9.6] - 2026-09-09

### Changed

- **Every user-visible string now presents Milton as a person, not the
  library's architecture** (`rules-library/platform/canonical-app-shape.md`
  §Milton is a person, not a place). On cadmus production the activity
  summary read "1 search · 2 documents read · 1 collection" and the working
  indicator and tool rows described the mechanics — both violations.
  - `summariseActivity()` drops the collection count; counts of searches and
    documents read stay ("1 search · 2 documents read").
  - `describe()` (the tool-row label) never returns a tool's name or a raw
    path/pattern for an unrecognised call; every branch returns a reader
    verb instead ("Read", "Looked for", "Looked for documents", "Looked
    through the library", "Checked", "Looked into it").
  - `ToolRow`'s expanded state no longer prints the tool name and raw
    command/path line; it still shows the tool's real result.
  - `Working`'s cycling placeholder is now exactly "Milton is looking…" /
    "Milton is reading…", dropping "Reading the shelves" (a forbidden
    architecture noun) and the rest of the whimsical word list.
  - `Composer`'s placeholder defaults to "Ask Milton…" (was "Ask anything")
    and its unscoped chip reads "The whole library" (was "All
    collections").
  - The stream-failure error frame reads "Milton can't be reached right
    now." in both `client.ts` (was "The agent answered `<status>`.") and
    `transcript.svelte.ts`'s `library_error` fallback (was "the agent
    failed").
    Event handling and component structure are unchanged — copy only. Pinned
    by `src/test/transcript.test.ts`, `src/test/tool-row.test.ts`,
    `src/test/working.test.ts`, `src/test/activity-group.test.ts`, and the
    extended `src/test/composer.test.ts`.

## [2026.9.5] - 2026-09-09

### Fixed

- **2026.9.4 shipped its own test file inside the published package.**
  `composer.test.ts` was co-located beside `composer.svelte` inside
  `src/lib`, which `svelte-package` packages wholesale — `dist/` (and the
  npm tarball) carried `composer.test.js` alongside the component. Moved to
  `src/test/composer.test.ts`, matching `@poodle64/ui`'s convention of
  keeping every test outside `src/lib` for exactly this reason. No
  behaviour change; 2026.9.4 is otherwise identical and was not deprecated
  on npm, but a consumer should take 2026.9.5.

## [2026.9.4] - 2026-09-09

### Fixed

- **`Composer` rendered its "All collections" scope chip even for a
  fixed-scope consumer.** A room with one shelf set never passes
  `documentName` or `collectionName`, which used to leave "All collections"
  as the sole entry in the chip row — console furniture with nothing to
  switch to. The chip row now renders only once there are two or more
  scopes to pick between; a fixed-scope consumer gets no chip and no space
  where it was. Covered by `src/test/composer.test.ts`, the package's first
  component test (also adds `src/test/setup.ts` and wires
  `vitest.config.ts`'s `setupFiles`, per `sveltekit-testing.md`).

## [2026.9.3] - 2026-09-09

### Fixed

- **A long citation title clipped at the edge on a phone.** The `Markdown`
  component's inline `code` span — how a citation's document title renders
  in running text — carried `white-space: nowrap` with no scroll wrapper, so
  a title longer than the container cut off at 390px with no way to read the
  rest, contained (no page scroll) but silently truncated. It now wraps at
  word boundaries (`white-space: normal; overflow-wrap: anywhere`), the same
  in-flow treatment as the prose around it; `@poodle64/ui`'s `.ds-prose`
  scroll-in-its-own-box pattern is reserved for wide block content (a table),
  not an inline identifier sitting inside a sentence. Verified at 390×844
  with a citation title long enough to force both a word wrap and, with no
  spaces at all, a mid-word break — no clipping, no horizontal scroll.
