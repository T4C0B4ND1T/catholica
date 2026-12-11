import Link from "next/link";
import { DateChip } from "@/components/DateChip";
import { ReadingsCarousel } from "@/components/ReadingsCarousel";
import { ReflectionPanel } from "@/components/ReflectionPanel";
import { SourceFooter } from "@/components/SourceFooter";
import { Card } from "@/components/ui/Card";
import { buttonClasses } from "@/components/ui/Button";
import { formatDay } from "@/lib/dates";
import { liturgicalDay } from "@/lib/liturgical/calendar";
import { upcomingHolyDay } from "@/lib/liturgical/holy-days";
import { saintsOfDay } from "@/lib/liturgical/saints";
import { usccbUrl } from "@/lib/sources/usccb-url";
import type { DailyReadings, LitColor, Season, ReflectionInsights, StudyGuide } from "@/lib/types";

const SEASONS: Record<Season, string> = {
  advent: "Advent",
  christmas: "Christmas",
  ordinary: "Ordinary Time",
  lent: "Lent",
  triduum: "Triduum",
  easter: "Easter",
};

const DOT: Record<LitColor, string> = {
  violet: "bg-lit-violet",
  rose: "bg-lit-rose",
  white: "bg-lit-white",
  red: "bg-lit-red",
  green: "bg-lit-green",
};
const RULE = DOT;

/** Why there are no readings to show: not saved yet, the lookup failed, saved nowhere while offline, or still loading. */
export type MissingReason = "unsaved" | "failed" | "offline" | "loading";

function Missing({ date, reason }: { date: string; reason: MissingReason }) {
  if (reason === "loading") {
    return (
      <Card data-testid="no-readings" className="text-center" aria-busy="true">
        <p className="text-muted-foreground">Loading the readings…</p>
      </Card>
    );
  }
  if (reason === "offline") {
    return (
      <Card data-testid="no-readings" className="text-center">
        <p>
          Not saved for offline. Connect to load, or{" "}
          <a href={usccbUrl(date)} className="inline-flex min-h-11 items-center underline underline-offset-4">
            open USCCB
          </a>
          .
        </p>
      </Card>
    );
  }
  return (
    <Card data-testid="no-readings" className="text-center">
      <p>{reason === "failed" ? "Couldn't load the readings right now." : "Readings for this day aren't saved yet."}</p>
      <a href={usccbUrl(date)} className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4">
        Open on USCCB
      </a>
    </Card>
  );
}

/** The Today screen for one day. Rendered on the server, or in the browser from cached readings when offline. */
export function TodayView({
  date,
  today,
  readings,
  reflection,
  insights = null,
  study = null,
  missing = "unsaved",
  children,
}: {
  date: string;
  today: string;
  readings: DailyReadings | null;
  reflection: string | null;
  insights?: ReflectionInsights | null;
  /** The study notes shown under each reading. */
  study?: StudyGuide | null;
  /** Shown in place of the readings when there are none. */
  missing?: MissingReason;
  /** Extra cards after the reflection (This Sunday). */
  children?: React.ReactNode;
}) {
  const day = liturgicalDay(date);
  const sections = readings?.sections ?? [];
  const saints = saintsOfDay(date, readings?.feast ?? "");
  // From today, the week ahead; on another day, that day alone.
  const holyDay = upcomingHolyDay(date, date === today ? 7 : 0);

  // Phone and iPad portrait: one column, in this order. iPad landscape and laptop: the readings on the left and the
  // Mass link, reflection and This Sunday beside them. The column wrappers are display:contents until then.
  return (
    <div className="flex flex-col gap-8 desk:grid desk:grid-cols-[minmax(0,1fr)_22rem] desk:grid-rows-[auto_auto_1fr] desk:items-start desk:gap-x-12">
      <header className="text-center desk:col-span-2">
        <DateChip date={date} today={today} />
        <h1 className="mt-3 font-display text-[2rem] leading-[1.15] tracking-[-0.02em]">
          {readings?.feast || SEASONS[day.season]}
        </h1>
        <div className={`mx-auto mt-3 h-px w-16 ${RULE[day.color]}`} aria-hidden="true" />
        <p className="small-caps mt-3 flex items-center justify-center gap-2 text-muted-foreground">
          <span className={`size-2.5 rounded-full ring-1 ring-border ${DOT[day.color]}`} aria-hidden="true" />
          <span className="sr-only">Liturgical color {day.color}.</span>
          <span>{SEASONS[day.season]}</span>
          <span aria-hidden="true">·</span>
          <span>
            Year {day.sundayCycle} · Week {day.weekdayCycle}
          </span>
        </p>
        {saints.length > 0 && (
          <ul className="mt-2 text-sm text-muted-foreground" data-testid="saints-of-day">
            {saints.map((s) => (
              <li key={s.name}>
                {s.label && <span>{s.label}: </span>}
                <span className="text-foreground">{s.name}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="contents desk:col-start-1 desk:row-start-2 desk:flex desk:flex-col desk:gap-8">
        {holyDay && (
          <Card featured data-testid="holy-day" className="text-center">
            <p className="small-caps text-muted-foreground">
              Holy day of obligation{holyDay.date === date ? " · today" : ` · ${formatDay(holyDay.date)}`}
            </p>
            <p className="mt-2 font-display text-xl leading-snug">{holyDay.name}</p>
            <p className="mt-2 text-sm text-muted-foreground">Vigil Masses are usually the evening before. Check the bulletin for times.</p>
          </Card>
        )}

        {readings && sections.length > 0 ? (
          <ReadingsCarousel key={date} date={date} sections={sections} study={study} />
        ) : (
          <Missing date={date} reason={missing} />
        )}
      </div>

      <div className="contents desk:col-start-2 desk:row-start-2 desk:row-span-2 desk:flex desk:flex-col desk:gap-8">
        <div className="flex justify-center">
          <Link href={`/mass?date=${date}`} className={buttonClasses("primary")}>
            Follow the Mass
          </Link>
        </div>

        <ReflectionPanel date={date} text={reflection} insights={insights} />

        {children}
      </div>

      {readings && sections.length > 0 && (
        <div className="desk:col-start-1 desk:row-start-3">
          <SourceFooter readings={readings} />
        </div>
      )}
    </div>
  );
}
