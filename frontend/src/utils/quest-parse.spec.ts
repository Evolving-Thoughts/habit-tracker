import { afterEach, describe, expect, it, vi } from "vitest";
import { durationLabel, parseQuest, type QuestParseKind } from "./quest-parse";

// A Tuesday.
const today = "2026-11-24";
const parse = (text: string, ignore?: ("date" | "duration")[]) =>
  parseQuest(text, { today, ignore });

afterEach(() => vi.useRealTimers());

describe("quest text: day and duration", () => {
  it("reads the example from the plan", () => {
    expect(parse("Steuererklärung morgen, 30 Minuten")).toEqual({
      title: "Steuererklärung",
      scheduledDate: "2026-11-25",
      plannedDurationMinutes: 30,
      matches: [
        {
          kind: "date",
          date: "2026-11-25",
          label: "morgen",
          start: 16,
          end: 22,
          text: "morgen",
        },
        {
          kind: "duration",
          minutes: 30,
          label: "30 Min.",
          start: 24,
          end: 34,
          text: "30 Minuten",
        },
      ],
    });
  });

  it("changes nothing when nothing is recognised", () => {
    expect(parse("Mama anrufen")).toEqual({
      title: "Mama anrufen",
      matches: [],
    });
    expect(parse("  Mama anrufen.  ").title).toBe("Mama anrufen.");
    expect(parse("Montags joggen").matches).toEqual([]);
    expect(parse("Hunde füttern").matches).toEqual([]);
    expect(parse("keine Stunde verlieren").matches).toEqual([]);
  });
});

describe("days", () => {
  it.each([
    ["heute Wäsche", "Wäsche", "2026-11-24", "heute"],
    ["Wäsche heute", "Wäsche", "2026-11-24", "heute"],
    ["morgen Zahnarzt anrufen", "Zahnarzt anrufen", "2026-11-25", "morgen"],
    ["Übermorgen Bad putzen", "Bad putzen", "2026-11-26", "übermorgen"],
    ["Bad putzen bis übermorgen", "Bad putzen", "2026-11-26", "übermorgen"],
  ])("%s", (text, title, date, label) => {
    const result = parse(text);
    expect(result.title).toBe(title);
    expect(result.scheduledDate).toBe(date);
    expect(result.matches[0].label).toBe(label);
  });

  it("keeps the capital of the sentence start", () => {
    expect(parse("Morgen einkaufen gehen").title).toBe("Einkaufen gehen");
    expect(parse("morgen einkaufen gehen").title).toBe("einkaufen gehen");
  });

  it.each([
    ["Zahnarzt am Freitag", "2026-11-27", "Fr., 27.11.", "am Freitag"],
    ["Zahnarzt Mittwoch", "2026-11-25", "Mi., 25.11.", "Mittwoch"],
    // The weekday of today means the next one.
    ["Zahnarzt Dienstag", "2026-12-01", "Di., 1.12.", "Dienstag"],
    ["Zahnarzt Montag", "2026-11-30", "Mo., 30.11.", "Montag"],
    ["Zahnarzt Sonntag", "2026-11-29", "So., 29.11.", "Sonntag"],
    [
      "Zahnarzt diesen Dienstag",
      "2026-11-24",
      "Di., 24.11.",
      "diesen Dienstag",
    ],
    // "nächsten" is the day in next week.
    [
      "Zahnarzt nächsten Freitag",
      "2026-12-04",
      "Fr., 4.12.",
      "nächsten Freitag",
    ],
    [
      "Zahnarzt am nächsten Montag",
      "2026-11-30",
      "Mo., 30.11.",
      "am nächsten Montag",
    ],
    [
      "Zahnarzt kommenden Mittwoch",
      "2026-12-02",
      "Mi., 2.12.",
      "kommenden Mittwoch",
    ],
  ])("%s", (text, date, label, words) => {
    const result = parse(text);
    expect(result.title).toBe("Zahnarzt");
    expect(result.scheduledDate).toBe(date);
    expect(result.matches[0]).toMatchObject({ label, text: words });
  });

  it("reads next week's day from a Sunday as well", () => {
    expect(
      parseQuest("nächsten Montag Sport", { today: "2026-11-29" })
        .scheduledDate,
    ).toBe("2026-11-30");
    expect(
      parseQuest("Montag Sport", { today: "2026-11-29" }).scheduledDate,
    ).toBe("2026-11-30");
  });

  it.each([
    ["am 3.12. Geschenk kaufen", "Geschenk kaufen", "2026-12-03", "Do., 3.12."],
    ["Geschenk kaufen am 3.12", "Geschenk kaufen", "2026-12-03", "Do., 3.12."],
    ["Termin 3.12.2027", "Termin", "2027-12-03", "Fr., 3.12.2027"],
    ["Termin 03.12.27", "Termin", "2027-12-03", "Fr., 3.12.2027"],
    ["Feier am 3. Dezember", "Feier", "2026-12-03", "Do., 3.12."],
    ["Feier am 3 dezember", "Feier", "2026-12-03", "Do., 3.12."],
    ["Feier 24. Nov. 2028", "Feier", "2028-11-24", "Fr., 24.11.2028"],
    ["Feier 5. März", "Feier", "2027-03-05", "Fr., 5.3.2027"],
  ])("%s", (text, title, date, label) => {
    const result = parse(text);
    expect(result.title).toBe(title);
    expect(result.scheduledDate).toBe(date);
    expect(result.matches[0].label).toBe(label);
  });

  it("puts a past day without a year into next year; today stays today", () => {
    expect(parse("Rechnung 1.11.").scheduledDate).toBe("2027-11-01");
    expect(parse("Geburtstag 2. Januar").scheduledDate).toBe("2027-01-02");
    expect(parse("Rechnung 24.11.").scheduledDate).toBe("2026-11-24");
  });

  it("ignores days that do not exist", () => {
    expect(parse("Termin 31.11.").matches).toEqual([]);
    expect(parse("Termin 30. Februar").matches).toEqual([]);
    expect(parse("Termin 3.13.").matches).toEqual([]);
    expect(parse("Termin 31.11.").title).toBe("Termin 31.11.");
  });

  it("counts the Berlin day by default", () => {
    vi.useFakeTimers();
    // 00:30 in Berlin on Wednesday.
    vi.setSystemTime(new Date("2026-11-24T23:30:00Z"));
    expect(parseQuest("morgen Sport").scheduledDate).toBe("2026-11-26");
  });
});

describe("durations", () => {
  it.each([
    ["30 Minuten", 30],
    ["30 minuten", 30],
    ["30 min", 30],
    ["30min", 30],
    ["30 Min.", 30],
    ["1 Minute", 1],
    ["1 Stunde", 60],
    ["eine Stunde", 60],
    ["2 Std.", 120],
    ["2 std", 120],
    ["2h", 120],
    ["anderthalb Stunden", 90],
    ["eineinhalb Stunden", 90],
    ["zweieinhalb Stunden", 150],
    ["1,5 h", 90],
    ["1.5 h", 90],
    ["0,25 Stunden", 15],
    ["eine halbe Stunde", 30],
    ["halbe Stunde", 30],
    ["eine Viertelstunde", 15],
    ["eine Dreiviertelstunde", 45],
    ["zwanzig Minuten", 20],
    ["fünfundvierzig Minuten", 45],
    ["einundzwanzig Minuten", 21],
    ["dreißig Minuten", 30],
    ["sechzig Minuten", 60],
    ["zwölf Minuten", 12],
    ["zwei Stunden", 120],
    ["1 Stunde und 30 Minuten", 90],
    ["2 h 15 min", 135],
  ])("Lesen %s", (words, minutes) => {
    const result = parse(`Lesen ${words}`);
    expect(result.title).toBe("Lesen");
    expect(result.plannedDurationMinutes).toBe(minutes);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]).toMatchObject({ kind: "duration", text: words });
  });

  it("takes connecting words into the range", () => {
    const result = parse("Joggen für ca. 20 Minuten");
    expect(result.title).toBe("Joggen");
    expect(result.matches[0]).toMatchObject({ text: "für ca. 20 Minuten" });
    expect(parse("Joggen etwa 20 min").matches[0].text).toBe("etwa 20 min");
  });

  it("never reads a decimal duration as a day", () => {
    expect(parse("Lesen 1.5 h", ["duration"])).toEqual({
      title: "Lesen 1.5 h",
      matches: [],
    });
  });

  it("skips durations longer than a day", () => {
    expect(parse("Wandern 25 Stunden").matches).toEqual([]);
    expect(parse("Wandern 0 Minuten").matches).toEqual([]);
  });

  it.each([
    [5, "5 Min."],
    [60, "1 Std."],
    [90, "1 Std. 30 Min."],
    [120, "2 Std."],
  ])("labels %i minutes as %s", (minutes, label) => {
    expect(durationLabel(minutes)).toBe(label);
  });
});

describe("title", () => {
  it.each([
    ["Kapitel lesen 45 min morgen", "Kapitel lesen"],
    ["Einkaufen, morgen, 20 min, Milch holen", "Einkaufen, Milch holen"],
    ["Steuer morgen und 30 Minuten", "Steuer"],
    ["Steuer morgen, 30 Minuten.", "Steuer"],
    ["Mama morgen anrufen.", "Mama anrufen."],
    ["Am Freitag für 30 Minuten aufräumen", "Aufräumen"],
    ["Morgen 1 Stunde Steuer machen", "Steuer machen"],
  ])("%s → %s", (text, title) => {
    expect(parse(text).title).toBe(title);
  });

  it("keeps the whole text when everything was recognised", () => {
    const result = parse("morgen 30 Minuten");
    expect(result.title).toBe("morgen 30 Minuten");
    expect(result.scheduledDate).toBe("2026-11-25");
    expect(result.plannedDurationMinutes).toBe(30);
  });

  it("counts only the first day and the first duration", () => {
    const result = parse("Sport morgen oder übermorgen, 30 min oder 1 h");
    expect(result.scheduledDate).toBe("2026-11-25");
    expect(result.plannedDurationMinutes).toBe(30);
    expect(result.title).toBe("Sport oder übermorgen, oder 1 h");
  });

  it("leaves a discarded kind in the title", () => {
    expect(parse("Zahnarzt morgen, 30 min", ["date"])).toMatchObject({
      title: "Zahnarzt morgen",
      plannedDurationMinutes: 30,
    });
    expect(parse("Zahnarzt morgen, 30 min", ["date"]).scheduledDate).toBe(
      undefined,
    );
    expect(parse("Zahnarzt morgen, 30 min", ["duration"])).toMatchObject({
      title: "Zahnarzt, 30 min",
      scheduledDate: "2026-11-25",
    });
  });

  it("gives ranges that cut exactly the recognised words", () => {
    const text = "Zahnarzt am Freitag, eine halbe Stunde";
    const result = parse(text);
    expect(result.matches.map((m) => text.slice(m.start, m.end))).toEqual([
      "am Freitag",
      "eine halbe Stunde",
    ]);
  });
});

describe("campaigns and categories", () => {
  const campaigns = [
    { id: 1, title: "Buch schreiben", icon: "book" },
    { id: 2, title: "Buch", icon: null },
    { id: 3, title: "Garten & Haus" },
    { id: 4, title: "Größe", icon: null },
    { id: 5, title: "Uni" },
  ];
  const categories = [
    { id: 10, name: "Sport", mark: "var(--color-mark-pine)" },
    { id: 11, name: "Schreiben" },
    { id: 12, name: "Haushalt & Garten" },
    { id: 13, name: "Ämter" },
  ];
  const named = (text: string, ignore?: QuestParseKind[]) =>
    parseQuest(text, { today, ignore, campaigns, categories });

  it("reads the full example with day and duration", () => {
    const text =
      "Kapitel 4 gliedern morgen 30 Minuten Kampagne Buch schreiben Kategorie Schreiben";
    const result = named(text);
    expect(result).toMatchObject({
      title: "Kapitel 4 gliedern",
      scheduledDate: "2026-11-25",
      plannedDurationMinutes: 30,
      campaignId: 1,
      categoryId: 11,
    });
    expect(
      result.matches.map((match) => [match.kind, match.label, match.text]),
    ).toEqual([
      ["date", "morgen", "morgen"],
      ["duration", "30 Min.", "30 Minuten"],
      ["campaign", "Buch schreiben", "Kampagne Buch schreiben"],
      ["category", "Schreiben", "Kategorie Schreiben"],
    ]);
    expect(result.matches[2]).toMatchObject({ id: 1, icon: "book" });
  });

  it.each([
    ["Kapitel gliedern Kampagne Buch schreiben", "Kampagne Buch schreiben"],
    [
      "Kapitel gliedern zur Kampagne Buch schreiben",
      "zur Kampagne Buch schreiben",
    ],
    [
      "Kapitel gliedern für die Kampagne Buch schreiben",
      "für die Kampagne Buch schreiben",
    ],
    [
      "Kapitel gliedern für Kampagne Buch schreiben",
      "für Kampagne Buch schreiben",
    ],
    ["Kampagne Buch schreiben: Kapitel gliedern", "Kampagne Buch schreiben"],
    [
      "Kapitel gliedern, Kampagne „Buch schreiben“",
      "Kampagne „Buch schreiben“",
    ],
  ])("finds the campaign after its keyword: %s", (text, words) => {
    const result = named(text);
    expect(result.campaignId).toBe(1);
    expect(result.title).toBe("Kapitel gliedern");
    expect(result.matches[0]).toMatchObject({ kind: "campaign", text: words });
  });

  it.each([
    ["Laufen Kategorie Sport", "Kategorie Sport"],
    ["Laufen in der Kategorie Sport", "in der Kategorie Sport"],
    ["Laufen in Kategorie Sport", "in Kategorie Sport"],
    ["Laufen, Kategorie Sport.", "Kategorie Sport"],
  ])("finds the category after its keyword: %s", (text, words) => {
    const result = parseQuest(text, { today, categories });
    expect(result.categoryId).toBe(10);
    expect(result.title).toBe("Laufen");
    expect(result.matches[0]).toMatchObject({
      kind: "category",
      id: 10,
      label: "Sport",
      text: words,
      mark: "var(--color-mark-pine)",
    });
  });

  it("matches without case, umlauts, ß and punctuation", () => {
    expect(named("Antrag kategorie aemter").categoryId).toBe(13);
    expect(named("Antrag KATEGORIE ÄMTER").categoryId).toBe(13);
    expect(named("Messen Kampagne groesse").campaignId).toBe(4);
    expect(named("Messen Kampagne Grösse").campaignId).toBe(4);
    expect(named("Kapitel Kampagne buch-schreiben").campaignId).toBe(1);
    expect(named("Kapitel Kampagne Buch schreiben.").title).toBe("Kapitel");
  });

  it("hears „und“ for „&“", () => {
    expect(named("Hecke Kampagne Garten und Haus")).toMatchObject({
      campaignId: 3,
      title: "Hecke",
    });
    expect(named("Fenster Kategorie Haushalt und Garten").categoryId).toBe(12);
  });

  it("forgives one recognition error in names of five letters or more", () => {
    // A letter missing, a word split or joined, a letter off.
    expect(named("Kapitel Kampagne Buch schreibn").campaignId).toBe(1);
    expect(named("Kapitel Kampagne Buchschreiben").campaignId).toBe(1);
    expect(named("Kapitel Kampagne Buch schreiben").campaignId).toBe(1);
    expect(named("Laufen Kategorie Spord").categoryId).toBe(10);
    expect(named("Laufen Kategorie Sports").title).toBe("Laufen");
    // The keyword too: a plural or one letter off.
    expect(named("Laufen Kathegorie Sport").categoryId).toBe(10);
    expect(named("Kapitel Kampagnen Buch schreiben").campaignId).toBe(1);
  });

  it("asks short names to be exact", () => {
    expect(named("Lernen Kampagne Uni").campaignId).toBe(5);
    expect(named("Lernen Kampagne Umi").campaignId).toBeUndefined();
    expect(named("Lernen Kampagne Bich").campaignId).toBeUndefined();
    expect(named("Laufen Kategorie Sportverein").categoryId).toBeUndefined();
  });

  it("takes the longest name, but an exact one over a near one", () => {
    expect(named("Kapitel Kampagne Buch schreiben").campaignId).toBe(1);
    expect(named("Lesen Kampagne Buch").campaignId).toBe(2);
    expect(named("Lesen Kampagne Buch lesen")).toMatchObject({
      campaignId: 2,
      title: "Lesen lesen",
    });
    expect(
      parseQuest("Lesen Kampagne Buch", {
        today,
        campaigns: [
          { id: 2, title: "Buch" },
          { id: 6, title: "Buche" },
        ],
      }).campaignId,
    ).toBe(2);
  });

  it("takes a campaign after „für“ only when spelt exactly", () => {
    const result = named("Kapitel 4 gliedern für Buch schreiben");
    expect(result).toMatchObject({
      campaignId: 1,
      title: "Kapitel 4 gliedern",
    });
    expect(result.matches[0].text).toBe("für Buch schreiben");
    // "Buch schreibn" is not exact; "Buch" alone is.
    expect(named("Kapitel für Buch schreibn")).toMatchObject({
      campaignId: 2,
      title: "Kapitel schreibn",
    });
    expect(named("Recherche für Buchschreiben").campaignId).toBeUndefined();
    // Never a category after "für" alone.
    expect(named("Schuhe für Sport kaufen").categoryId).toBeUndefined();
  });

  it("never takes a bare name", () => {
    expect(named("Buch schreiben morgen")).toMatchObject({
      title: "Buch schreiben",
      matches: [expect.objectContaining({ kind: "date" })],
    });
    expect(named("Sport machen").matches).toEqual([]);
    expect(named("Schreiben üben").matches).toEqual([]);
  });

  it("leaves an unknown name in the title", () => {
    expect(named("Laufen Kategorie Fitness")).toEqual({
      title: "Laufen Kategorie Fitness",
      matches: [],
    });
  });

  it("names only what it was given", () => {
    expect(parse("Laufen Kategorie Sport")).toEqual({
      title: "Laufen Kategorie Sport",
      matches: [],
    });
    expect(
      parseQuest("Kapitel Kampagne Buch schreiben", { today, campaigns: [] })
        .campaignId,
    ).toBeUndefined();
  });

  it("counts the first campaign and the first category", () => {
    const result = named("Laufen Kategorie Sport Kategorie Schreiben");
    expect(result.categoryId).toBe(10);
    expect(result.title).toBe("Laufen Kategorie Schreiben");
  });

  it("leaves a discarded kind in the title", () => {
    expect(
      named("Kapitel Kampagne Buch schreiben Kategorie Sport", ["campaign"]),
    ).toMatchObject({
      title: "Kapitel Kampagne Buch schreiben",
      categoryId: 10,
    });
    expect(
      named("Kapitel Kampagne Buch schreiben Kategorie Sport", ["category"]),
    ).toMatchObject({ title: "Kapitel Kategorie Sport", campaignId: 1 });
  });

  it("drops an „und“ between two names and never leaves the title empty", () => {
    expect(
      named("Kapitel Kampagne Buch schreiben und Kategorie Schreiben").title,
    ).toBe("Kapitel");
    // Only names: the text stays the title, the names still count.
    expect(named("Kampagne Buch schreiben")).toMatchObject({
      title: "Kampagne Buch schreiben",
      campaignId: 1,
    });
    expect(named("Morgen Kampagne Buch schreiben Kapitel 4").title).toBe(
      "Kapitel 4",
    );
  });

  it("reads a day in a campaign's name as part of the name", () => {
    const result = parseQuest("Laufen Kampagne Sport am Montag morgen", {
      today,
      campaigns: [{ id: 9, title: "Sport am Montag" }],
    });
    expect(result).toMatchObject({
      title: "Laufen",
      campaignId: 9,
      scheduledDate: "2026-11-25",
    });
  });

  it("gives ranges that cut exactly the recognised words", () => {
    const text = "Kapitel, für die Kampagne Buch schreiben, Kategorie Sport";
    const result = named(text);
    expect(result.matches.map((m) => text.slice(m.start, m.end))).toEqual([
      "für die Kampagne Buch schreiben",
      "Kategorie Sport",
    ]);
    expect(result.title).toBe("Kapitel");
  });
});

describe("new campaigns and categories", () => {
  const campaigns = [{ id: 1, title: "Buch schreiben" }];
  const categories = [{ id: 10, name: "Sport" }];
  const fresh = (text: string, ignore?: QuestParseKind[]) =>
    parseQuest(text, { today, ignore, campaigns, categories, offerNew: true });

  it("offers a category that matches nothing, up to the day", () => {
    const text = "Wäsche waschen Kategorie Haushalt morgen";
    const result = fresh(text);
    expect(result).toEqual({
      title: "Wäsche waschen",
      scheduledDate: "2026-11-25",
      newCategory: "Haushalt",
      matches: [
        {
          kind: "category",
          isNew: true,
          label: "Haushalt",
          start: 15,
          end: 33,
          text: "Kategorie Haushalt",
        },
        expect.objectContaining({ kind: "date", text: "morgen" }),
      ],
    });
    expect(result.categoryId).toBeUndefined();
  });

  it("takes several words up to a duration, a comma, a period or the end", () => {
    expect(
      fresh("Kisten packen Kampagne Umzug nach Berlin 30 Minuten"),
    ).toMatchObject({
      title: "Kisten packen",
      newCampaign: "Umzug nach Berlin",
      plannedDurationMinutes: 30,
    });
    expect(fresh("Kisten packen Kampagne Umzug, dringend")).toMatchObject({
      title: "Kisten packen, dringend",
      newCampaign: "Umzug",
    });
    expect(fresh("Kisten packen Kampagne Umzug. Dringend").newCampaign).toBe(
      "Umzug",
    );
    expect(fresh("Kisten packen Kampagne Umzug nach Berlin").newCampaign).toBe(
      "Umzug nach Berlin",
    );
  });

  it("ends a name at the connecting words of a day or duration", () => {
    expect(fresh("Laufen Kampagne Marathon am Freitag")).toMatchObject({
      title: "Laufen",
      newCampaign: "Marathon",
      scheduledDate: "2026-11-27",
    });
    expect(fresh("Laufen Kampagne Marathon für 45 Minuten")).toMatchObject({
      newCampaign: "Marathon",
      plannedDurationMinutes: 45,
    });
    // "und" before what comes next stays out of the name.
    expect(fresh("Laufen Kampagne Marathon und morgen")).toMatchObject({
      title: "Laufen",
      newCampaign: "Marathon",
      scheduledDate: "2026-11-25",
    });
  });

  it("capitalises the first letter", () => {
    expect(fresh("Wäsche kategorie haushalt").newCategory).toBe("Haushalt");
    expect(fresh("Kisten kampagne umzug nach berlin").newCampaign).toBe(
      "Umzug nach berlin",
    );
  });

  it("separates the two keywords, new or not", () => {
    expect(
      fresh("Kisten packen Kampagne Umzug Kategorie Haushalt morgen"),
    ).toMatchObject({
      title: "Kisten packen",
      newCampaign: "Umzug",
      newCategory: "Haushalt",
      scheduledDate: "2026-11-25",
    });
    expect(
      fresh("Kisten packen Kategorie Haushalt und Kampagne Umzug"),
    ).toMatchObject({
      title: "Kisten packen",
      newCampaign: "Umzug",
      newCategory: "Haushalt",
    });
    // An existing name on the other side.
    expect(fresh("Kisten Kampagne Umzug in der Kategorie Sport")).toMatchObject(
      {
        title: "Kisten",
        newCampaign: "Umzug",
        categoryId: 10,
      },
    );
    expect(
      fresh("Kapitel Kategorie Lektorat Kampagne Buch schreiben"),
    ).toMatchObject({
      title: "Kapitel",
      campaignId: 1,
      newCategory: "Lektorat",
    });
  });

  it("prefers an existing name, also one with a small error", () => {
    const result = fresh("Laufen Kategorie Spord");
    expect(result.categoryId).toBe(10);
    expect(result.newCategory).toBeUndefined();
    expect(fresh("Kapitel Kampagne Buch schreibn")).toMatchObject({
      campaignId: 1,
      title: "Kapitel",
    });
  });

  it("never offers a name after a bare „für“", () => {
    expect(fresh("Kisten packen für Umzug")).toEqual({
      title: "Kisten packen für Umzug",
      matches: [],
    });
  });

  it("offers nothing without a word after the keyword", () => {
    expect(fresh("Flyer für die Kampagne").matches).toEqual([]);
    expect(fresh("Flyer Kampagne morgen")).toMatchObject({
      title: "Flyer Kampagne",
      matches: [expect.objectContaining({ kind: "date" })],
    });
    expect(fresh("Flyer Kampagne, morgen").newCampaign).toBeUndefined();
  });

  it("offers only when asked and the list is known", () => {
    expect(
      parseQuest("Wäsche Kategorie Haushalt", { today, categories }).matches,
    ).toEqual([]);
    expect(
      parseQuest("Wäsche Kategorie Haushalt", { today, offerNew: true })
        .matches,
    ).toEqual([]);
    // An empty list is known: everything named is new.
    expect(
      parseQuest("Wäsche Kategorie Haushalt", {
        today,
        categories: [],
        offerNew: true,
      }).newCategory,
    ).toBe("Haushalt");
  });

  it("leaves a discarded new name in the title", () => {
    expect(fresh("Wäsche Kategorie Haushalt morgen", ["category"])).toEqual({
      title: "Wäsche Kategorie Haushalt",
      scheduledDate: "2026-11-25",
      matches: [expect.objectContaining({ kind: "date" })],
    });
  });

  it("offers no name longer than the server takes", () => {
    const long = "Haushalt ".repeat(7).trim();
    expect(long.length).toBeGreaterThan(60);
    expect(fresh(`Wäsche Kategorie ${long}`).newCategory).toBeUndefined();
    expect(fresh(`Kisten Kampagne ${long}`).newCampaign).toBe(long);
  });

  it("counts the first keyword with a name", () => {
    expect(fresh("Wäsche Kategorie Haushalt Kategorie Putzen")).toMatchObject({
      title: "Wäsche Kategorie Putzen",
      newCategory: "Haushalt",
    });
  });
});

describe("times of day", () => {
  const read = (text: string) => parseQuest(text, { today: TODAY_FOR_TIME });
  const TODAY_FOR_TIME = "2026-11-26";

  it("reads the usual ways to say a time, 'um' taken in", () => {
    expect(read("Zahnarzt um 13 Uhr")).toMatchObject({
      title: "Zahnarzt",
      timeOfDay: "13:00",
    });
    expect(read("Zahnarzt 13:30").timeOfDay).toBe("13:30");
    expect(read("Zahnarzt um 9.15 Uhr").timeOfDay).toBe("09:15");
    expect(read("Zahnarzt um 9.15").timeOfDay).toBe("09:15");
    expect(read("Zahnarzt 13 Uhr 30").timeOfDay).toBe("13:30");
    expect(read("Zahnarzt um dreizehn Uhr").timeOfDay).toBe("13:00");
    expect(read("Anruf gegen 8 Uhr")).toMatchObject({
      title: "Anruf",
      timeOfDay: "08:00",
    });
  });

  it("goes with a day and a duration, each its own chip", () => {
    const parsed = read("morgen um 13 Uhr Zahnarzt für 45 Minuten");
    expect(parsed).toMatchObject({
      title: "Zahnarzt",
      scheduledDate: "2026-11-27",
      timeOfDay: "13:00",
      plannedDurationMinutes: 45,
    });
    expect(parsed.matches.map(({ kind, label }) => [kind, label])).toEqual([
      ["date", "morgen"],
      ["time", "13:00 Uhr"],
      ["duration", "45 Min."],
    ]);
  });

  it("never takes a date, a duration or an impossible hour for a time", () => {
    expect(read("Steuer 13.12.").timeOfDay).toBeUndefined();
    expect(read("Steuer 13.12.").scheduledDate).toBe("2026-12-13");
    expect(read("Lernen 2 Stunden").timeOfDay).toBeUndefined();
    expect(read("Party um 25 Uhr").timeOfDay).toBeUndefined();
    expect(read("Bus 13 Uhr 30 Minuten")).toMatchObject({
      timeOfDay: "13:00",
      plannedDurationMinutes: 30,
    });
  });

  it("leaves the words in the title when the chip is discarded", () => {
    expect(
      parseQuest("Zahnarzt um 13 Uhr", {
        today: TODAY_FOR_TIME,
        ignore: ["time"],
      }),
    ).toMatchObject({ title: "Zahnarzt um 13 Uhr" });
  });
});

describe("hashtags", () => {
  const campaigns = [
    { id: 1, title: "Buch schreiben", icon: "book" },
    { id: 2, title: "Buch", icon: null },
    { id: 3, title: "Arbeit" },
  ];
  const categories = [
    { id: 10, name: "Arbeit", mark: "var(--color-mark-pine)" },
    { id: 11, name: "Ämter" },
    { id: 12, name: "Release" },
  ];
  const tagged = (text: string, ignore?: QuestParseKind[]) =>
    parseQuest(text, { today, ignore, campaigns, categories, offerNew: true });

  it("reads the example: a category tag leaves the title", () => {
    const result = tagged("Bugfixen #Arbeit");
    expect(result).toMatchObject({ title: "Bugfixen", categoryId: 10 });
    expect(result.campaignId).toBeUndefined();
    expect(result.matches).toEqual([
      expect.objectContaining({
        kind: "category",
        id: 10,
        label: "Arbeit",
        text: "#Arbeit",
      }),
    ]);
  });

  it("takes a campaign name with a space, spelt exactly", () => {
    expect(tagged("Kapitel 4 #Buch schreiben morgen")).toMatchObject({
      title: "Kapitel 4",
      campaignId: 1,
      scheduledDate: "2026-11-25",
    });
  });

  it("takes the name joined or with a hyphen", () => {
    expect(tagged("Kapitel #BuchSchreiben").campaignId).toBe(1);
    expect(tagged("Kapitel #buch-schreiben").campaignId).toBe(1);
  });

  it("prefers the longest name", () => {
    expect(tagged("Kapitel #Buch").campaignId).toBe(2);
    expect(tagged("Kapitel #Buch schreiben").campaignId).toBe(1);
  });

  it("ignores case and umlauts", () => {
    expect(tagged("Antrag #aemter").categoryId).toBe(11);
  });

  it("takes one campaign and one category", () => {
    const result = tagged("Bugfixen #Release #Buch schreiben");
    expect(result).toMatchObject({
      title: "Bugfixen",
      categoryId: 12,
      campaignId: 1,
    });
  });

  it("counts a name that is both as the category", () => {
    expect(tagged("Bugfixen #Arbeit")).toMatchObject({ categoryId: 10 });
  });

  it("leaves an unknown tag and a # inside a word in the title", () => {
    expect(tagged("Lernen #Unbekannt").title).toBe("Lernen #Unbekannt");
    expect(tagged("C#Arbeit lernen").categoryId).toBeUndefined();
    expect(tagged("Lernen #Unbekannt").newCategory).toBeUndefined();
  });

  it("puts a discarded tag back into the title", () => {
    const result = tagged("Bugfixen #Release", ["category"]);
    expect(result.title).toBe("Bugfixen #Release");
    expect(result.categoryId).toBeUndefined();
  });

  it("falls back to the campaign of the same name once the category is discarded", () => {
    expect(tagged("Bugfixen #Arbeit", ["category"]).campaignId).toBe(3);
  });

  it("lets a tag win over a keyword of the same kind", () => {
    const result = tagged("Bugfixen #Release Kategorie Ämter");
    expect(result.categoryId).toBe(12);
    expect(result.title).toBe("Bugfixen Kategorie Ämter");
  });
});

describe("hashtags chosen as new", () => {
  const campaigns = [{ id: 1, title: "Buch schreiben" }];
  const categories = [{ id: 10, name: "Arbeit" }];

  it("reads a tag chosen as a new category, and leaves it in the title otherwise", () => {
    const result = parseQuest("Kartons packen #Umzug", {
      today,
      campaigns,
      categories,
      offerNew: true,
      newTags: [{ kind: "category", name: "Umzug" }],
    });
    expect(result).toMatchObject({
      title: "Kartons packen",
      newCategory: "Umzug",
    });
    expect(result.matches).toEqual([
      expect.objectContaining({
        kind: "category",
        isNew: true,
        text: "#Umzug",
      }),
    ]);
    expect(
      parseQuest("Kartons packen #Umzug", {
        today,
        campaigns,
        categories,
        offerNew: true,
      }).title,
    ).toBe("Kartons packen #Umzug");
  });

  it("reads a tag chosen as a new campaign", () => {
    expect(
      parseQuest("Kartons packen #Umzug", {
        today,
        campaigns,
        categories,
        offerNew: true,
        newTags: [{ kind: "campaign", name: "Umzug" }],
      }),
    ).toMatchObject({ title: "Kartons packen", newCampaign: "Umzug" });
  });
});
