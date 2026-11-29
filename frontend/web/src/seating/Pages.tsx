import { useState } from "react";
import { useParams } from "react-router-dom";
import { ApiError } from "@biletflow/shared";
import type { Locale } from "@biletflow/shared";
import { useEventRequest, useResource } from "../events/data";
import { parseEvent, parseTicketTypes } from "../events/contracts";
import { seatingCopy } from "./copy";
import { parseLayouts } from "./model";
import { SeatBooking } from "./SeatBooking";
import { LayoutBuilder } from "./LayoutBuilder";
import { BackLink } from "../BackLink";
export function SeatPage({ locale }: { locale: Locale }) {
  const { eventId = "" } = useParams();
  return <SeatBooking key={eventId} eventId={eventId} locale={locale} />;
}
export function SeatingSetup({ locale }: { locale: Locale }) {
  const { eventId = "" } = useParams();
  const t = seatingCopy[locale];
  const event = useResource(
    `/api/v1/events/${encodeURIComponent(eventId)}`,
    parseEvent,
  );
  return (
    <>
      <BackLink to={`/organizer/events/${encodeURIComponent(eventId)}/edit`}>{t.back}</BackLink>
      <h1>{t.setup}</h1>
      {event.error ? (
        <p role="alert">
          {t.error}
          <button onClick={event.reload}>{t.refresh}</button>
        </p>
      ) : event.data ? (
        <SetupForm key={eventId} event={event.data} locale={locale} />
      ) : (
        <p>{t.loading}</p>
      )}
    </>
  );
}
function SetupForm({
  event,
  locale,
}: {
  event: ReturnType<typeof parseEvent>;
  locale: Locale;
}) {
  const t = seatingCopy[locale];
  const request = useEventRequest();
  const layouts = useResource(
    `/api/v1/venues/${encodeURIComponent(event.venue_id)}/layouts`,
    parseLayouts,
  );
  const tickets = useResource(
    `/api/v1/events/${encodeURIComponent(event.id)}/ticket-types`,
    parseTicketTypes,
  );
  const [layout, setLayout] = useState(event.layout_id ?? "");
  const [assigned, setAssigned] = useState(event.seating_mode === "assigned");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"saved" | "error" | "locked" | "layoutCreated" | null>(
    null,
  );
  const [building, setBuilding] = useState(false);
  // The server refuses seating changes once orders exist; until then any live event can change.
  const draft = event.status !== "cancelled";
  return (
    <div className="seating">
      <p>{t.draft}</p>
      <form
        onChange={() => setResult(null)}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !draft) return;
          if (
            assigned &&
            !layouts.data?.some(
              (l) => l.id === layout && l.venue_id === event.venue_id,
            )
          ) {
            setResult("error");
            return;
          }
          setBusy(true);
          setResult(null);
          void request(`/api/v1/events/${encodeURIComponent(event.id)}`, {
            method: "PATCH",
            body: {
              seating_mode: assigned ? "assigned" : "general_admission",
              layout_id: assigned ? layout : null,
            },
          })
            .then(() => setResult("saved"))
            .catch((e: unknown) =>
              setResult(
                e instanceof ApiError && e.code === "event_seating_locked" ? "locked" : "error",
              ),
            )
            .finally(() => setBusy(false));
        }}
      >
        <fieldset disabled={busy || !draft} className="seating-row">
          <legend className="visually-hidden">{t.setup}</legend>
          <label>
            {t.mode}
            <select
              value={assigned ? "assigned" : "general_admission"}
              onChange={(e) => setAssigned(e.target.value === "assigned")}
            >
              <option value="general_admission">{t.general}</option>
              <option value="assigned">{t.assigned}</option>
            </select>
          </label>
          {assigned && (
            <label>
              {t.layout}
              <select
                required
                value={layout}
                onChange={(e) => setLayout(e.target.value)}
              >
                <option value="">{t.none}</option>
                {layouts.data
                  ?.filter((l) => l.venue_id === event.venue_id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button
            disabled={
              assigned &&
              !layouts.data?.some(
                (l) => l.id === layout && l.venue_id === event.venue_id,
              )
            }
          >
            {t.save}
          </button>
        </fieldset>
      </form>
      {!!layouts.error && (
        <p role="alert">
          {t.error}
          <button onClick={layouts.reload}>{t.refresh}</button>
        </p>
      )}
      {layouts.data?.length === 0 && !building && <p>{t.empty}</p>}
      {draft &&
        (building ? (
          <LayoutBuilder
            venueId={event.venue_id}
            locale={locale}
            onCancel={() => setBuilding(false)}
            onCreated={(created) => {
              setBuilding(false);
              setAssigned(true);
              setLayout(created.id);
              setResult("layoutCreated");
              layouts.reload();
            }}
          />
        ) : (
          <button type="button" className="secondary seat-builder-open" onClick={() => setBuilding(true)}>
            + {t.build}
          </button>
        ))}
      {result && (
        <p role={result === "error" || result === "locked" ? "alert" : "status"}>{t[result]}</p>
      )}
      <h2>{t.category}</h2>
      {!!tickets.error && (
        <p role="alert">
          {t.error}
          <button onClick={tickets.reload}>{t.refresh}</button>
        </p>
      )}
      {tickets.data?.items.map((ticket) => (
        <CategoryForm
          key={ticket.id}
          eventId={event.id}
          ticket={ticket}
          locale={locale}
          disabled={!draft || busy}
        />
      ))}
    </div>
  );
}
function CategoryForm({
  eventId,
  ticket,
  locale,
  disabled,
}: {
  eventId: string;
  ticket: ReturnType<typeof parseTicketTypes>["items"][number];
  locale: Locale;
  disabled: boolean;
}) {
  const request = useEventRequest();
  const t = seatingCopy[locale];
  const [value, setValue] = useState(ticket.price_category ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"categorySaved" | "error" | null>(null);
  return (
    <form
      onChange={() => setResult(null)}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || disabled) return;
        setBusy(true);
        setResult(null);
        void request(
          `/api/v1/events/${encodeURIComponent(eventId)}/ticket-types/${encodeURIComponent(ticket.id)}`,
          { method: "PATCH", body: { price_category: value.trim() || null } },
        )
          .then(() => setResult("categorySaved"))
          .catch(() => setResult("error"))
          .finally(() => setBusy(false));
      }}
    >
      <fieldset disabled={busy || disabled} className="seating-row">
        <legend className="visually-hidden">{ticket.name}</legend>
        <label>
          {ticket.name}
          <input
            value={value}
            maxLength={120}
            placeholder="standard, vip…"
            list="seating-categories"
            aria-label={`${t.category} · ${ticket.name}`}
            onChange={(e) => setValue(e.target.value)}
          />
          <datalist id="seating-categories">
            <option value="standard" />
            <option value="vip" />
          </datalist>
        </label>
        <button>{t.save}</button>
      </fieldset>
      {result && (
        <p role={result === "error" ? "alert" : "status"}>{t[result]}</p>
      )}
    </form>
  );
}
