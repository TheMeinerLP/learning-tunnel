import type { Lang } from '../types';
import type { AxisId } from './profile';

// Every user-facing text lives in one table per language. Model-facing text (tool refusals,
// the tutor section) and internal identifiers stay in English.

export type AnalysisBrief = {
  blockId: string;
  topic: string;
  from: string;
  to: string;
  day: string;
  learningType: string | null;
  files: {
    log: string;
    profile: string;
    topic: string;
    report: string;
    earlier: readonly string[];
    reviews: string;
  };
};

export type Strings = {
  commandDescription: string;
  usage: string;
  noBlockRunning: string;
  blockEndedReply: string;
  paneTitle: string;
  paneNoBlock: string;
  paneStartHint: string;
  /** Fallback for an empty stage, e.g. `start`. */
  stageStart: string;
  chainEmpty: string;
  startRitual: (topic: string, minutes: number, until: string) => string;
  firstBlockLine: string;
  statusLine: (topic: string, minutesLeft: number | null) => string;
  statusText: (topic: string, minutesLeft: number | null, stage: string, goal: string | null) => string;
  paneTopic: (topic: string) => string;
  paneGoal: (goal: string | null) => string;
  paneEnded: string;
  paneTimeLeft: (minutes: number) => string;
  paneStage: (stage: string) => string;
  paneChain: (chain: string) => string;
  paneParked: (count: number) => string;
  paneAnalysis: string;
  blockEndedToast: string;
  parkedToast: string;
  analysisReadyToast: string;
  analysisFailedToast: string;
  analysisDescription: (topic: string) => string;
  exitRitual: (topic: string, chain: string) => string;
  rulesTemplate: string;
  /** The question in the start reply, when the topic has no learning type yet. */
  typeQuestion: string;
  /** Rules for each preset learning type, seeded into the topic's rules file. */
  typeRules: Record<'code' | 'concept' | 'language' | 'method' | 'math', string>;
  /** Rules seed for any other learning type: the tutor derives and confirms them. */
  customTypeRules: string;
  profileTemplate: string;
  parkingTemplate: string;
  analysisBrief: (brief: AnalysisBrief) => string;
  /** The cockpit line with the number of review items due today. */
  paneReviewsDue: (count: number) => string;
  /** The eight axis names of the profile card and chart, in axis order. */
  radarAxis: Record<AxisId, string>;
  /** The chart title: who the card is for, its day and the number of blocks in its window. */
  radarTitle: (who: string, day: string, blocks: number) => string;
  /** Who a card belongs to when it has no name. */
  radarLearner: string;
  /** The names of the two cards in an overlay when they have none: the first and the second. */
  radarLearnerA: string;
  radarLearnerB: string;
  /** The overlay title: the two names. */
  radarCompare: (a: string, b: string) => string;
  /** The reply to `/learn profile`: where the chart is written. */
  profileWritten: (svgPath: string) => string;
  /** The header row of the profile table in the reply. */
  profileTableHead: string;
  /** The reply to a comparison that was written: the two names, where the overlay is. */
  compareDone: (mine: string, theirs: string, svgPath: string) => string;
  /** One of the largest differences: label, both scores, the absolute difference. */
  compareDifference: (label: string, mine: number, theirs: number, difference: number) => string;
  /** Said when no axis has a score on both sides. */
  compareNone: string;
  /** Refusals of `/learn compare`. `found` is what the other card holds, `ours` the version this mod writes. */
  compareRefusal: {
    unreadable: (path: string) => string;
    notCard: (path: string) => string;
    schemaVersion: (found: unknown, ours: number) => string;
    formula: (found: unknown, ours: number) => string;
  };
  /** Heads the due review items in the block context; the items follow as lines. */
  reviewHeading: string;
  reviewAdded: (due: string) => string;
  reviewRecorded: (due: string) => string;
  /** The learner's own words about applying an idea: the observation rule for the tutor. */
  observeTransfer: string;
  reviewRefusal: {
    noBlock: string;
    confidenceInvalid: string;
    itemMissing: string;
    actionInvalid: string;
    recalledInvalid: string;
    kindInvalid: string;
    invalidFile: string;
    duplicate: (item: string) => string;
    unknownItem: (item: string) => string;
  };
};

// The v1.0 default rules files, byte for byte. A rules file that still equals one of them is
// replaced by the v1.1 default on the next block start; any edited file is left alone.
export const LEGACY_RULES: Record<Lang, string> = {
  en: [
    '---',
    'type: note',
    '---',
    '',
    '# Teaching rules',
    '',
    'Edit this list to change how the tutor teaches. The tutor reads it at the start of each block.',
    '',
    '- One task per message, short.',
    '- Do not mention unrelated projects.',
    "- Every new explanation gets an analogy from the learner's world (from \"About me\") and its link to the previous concept, and says where the analogy breaks.",
    '- Show a small diagram when structure matters.',
    '- Every step ends in something concrete the learner can run or see.',
    '- The learner types, the tutor reviews; the tutor does not do the work for them.',
    '- Compiler and runtime errors are teaching moments: read them together.',
    '',
  ].join('\n'),
  de: [
    '---',
    'type: note',
    '---',
    '',
    '# Lehrregeln',
    '',
    'Diese Liste bestimmt, wie der Tutor lehrt. Der Tutor liest sie zu Beginn jedes Blocks. Bearbeite sie, wenn du etwas ändern willst.',
    '',
    '- Eine Aufgabe pro Nachricht, kurz.',
    '- Keine anderen Projekte erwähnen.',
    '- Jede neue Erklärung bekommt eine Analogie aus deiner Welt („Über mich“) und den Bezug zum vorigen Konzept, und sie sagt, wo die Analogie nicht mehr trägt.',
    '- Ein kleines Diagramm zeigen, wenn Struktur zählt.',
    '- Jeder Schritt endet mit etwas Konkretem, das du ausführen oder sehen kannst.',
    '- Du tippst, der Tutor prüft; der Tutor macht die Arbeit nicht für dich.',
    '- Compiler- und Laufzeitfehler sind Lernmomente: gemeinsam lesen.',
    '',
  ].join('\n'),
};

/** A rules file: frontmatter, a heading, an intro line and the list of rules. */
function ruleFile(heading: string, intro: string, rules: readonly string[]): string {
  return [
    '---',
    'type: note',
    '---',
    '',
    `# ${heading}`,
    '',
    intro,
    '',
    ...rules.map((rule) => `- ${rule}`),
    '',
  ].join('\n');
}

const EN: Strings = {
  commandDescription: 'Start a learning block (learning-tunnel): /learn <topic> [minutes] · /learn stop',
  usage: 'Usage: /learn <topic> [minutes] · /learn stop · /learn profile · /learn compare <path>',
  noBlockRunning: 'No learning block running.',
  blockEndedReply: 'Block ended. The analysis runs in the background.',
  paneTitle: 'Tunnel',
  paneNoBlock: 'No learning block in this session.',
  paneStartHint: 'Start: /learn <topic> [minutes]',
  stageStart: 'start',
  chainEmpty: '(empty so far)',
  startRitual: (topic, minutes, until) =>
    [
      `Learning block "${topic}" runs ${minutes} min, until ${until}.`,
      'Music on. Clear your head: send everything on your mind as `park: …` lines. Then the goal of this block in one sentence.',
    ].join('\n'),
  firstBlockLine: 'In one or two lines: what do you already know well? Your tutor will draw analogies from it.',
  statusLine: (topic, minutesLeft) =>
    minutesLeft === null ? `${topic} · block ended` : `${topic} · ${minutesLeft} min left`,
  statusText: (topic, minutesLeft, stage, goal) =>
    minutesLeft === null
      ? `Learning block "${topic}" has ended. The analysis is running or done.`
      : `Learning block "${topic}": ${minutesLeft} min left, stage: ${stage}, goal: ${goal ?? 'still open'}.`,
  paneTopic: (topic) => `Topic: ${topic}`,
  paneGoal: (goal) => `Goal: ${goal ?? '(still open)'}`,
  paneEnded: 'Block ended',
  paneTimeLeft: (minutes) => `Time left: ${minutes} min`,
  paneStage: (stage) => `Stage: ${stage}`,
  paneChain: (chain) => `Concept chain: ${chain}`,
  paneParked: (count) => `Parked: ${count}`,
  paneAnalysis: 'Analysis:',
  blockEndedToast: 'Block ended',
  parkedToast: 'parked',
  analysisReadyToast: 'Analysis ready',
  analysisFailedToast: 'Analysis could not start',
  analysisDescription: (topic) => `Learning block analysis ${topic}`,
  exitRitual: (topic, chain) =>
    [
      `The learning block "${topic}" has ended. Concept chain of this block: ${chain}.`,
      'Ask the learner three recall questions about the concepts of this block. Close with one line: where you start next time.',
      'Introduce no new concepts.',
    ].join('\n'),
  observeTransfer:
    'When the learner applies an idea to a new case, log it with learn_observe: transfer-succeeded if it works, transfer-failed if it does not.',
  paneReviewsDue: (count) => `Reviews due: ${count}`,
  radarAxis: {
    retention: 'Retention',
    focus: 'Focus',
    accuracy: 'Accuracy',
    curiosity: 'Curiosity',
    transfer: 'Transfer',
    analogy: 'Analogy response',
    persistence: 'Persistence',
    calibration: 'Calibration',
  },
  radarTitle: (who, day, blocks) => `${who} · ${day} · last ${blocks} blocks`,
  radarLearner: 'Learner',
  radarLearnerA: 'Learner A',
  radarLearnerB: 'Learner B',
  radarCompare: (a, b) => `${a} vs. ${b}`,
  profileWritten: (svgPath) => `Profile card written: ${svgPath}`,
  profileTableHead: '| Axis | Score | n |',
  compareDone: (mine, theirs, svgPath) =>
    `Compared ${mine} with ${theirs}. Overlay written: ${svgPath}\nLargest differences (${mine} | ${theirs}):`,
  compareDifference: (label, mine, theirs, difference) => `- ${label}: ${mine} | ${theirs} (Δ ${difference})`,
  compareNone: 'No axis has a score on both sides.',
  compareRefusal: {
    unreadable: (path) => `Cannot read ${path}. Relative paths are taken from the storage folder, ~ from your home folder.`,
    notCard: (path) => `${path} is not a learning profile card.`,
    schemaVersion: (found, ours) => `Cannot compare: schema version ${String(found)} differs from ${ours}.`,
    formula: (found, ours) =>
      `Cannot compare: formula version ${String(found)} differs from ${ours}. Both cards must come from the same formula.`,
  },
  reviewHeading:
    'Reviews due. Ask these first, one at a time, before new material. Before you reveal whether an answer was right, ask: "How sure are you, 1–5?" Then record the answer with learn_review (action result, recalled true or false, confidence 1 to 5):',
  reviewAdded: (due) => `added, due ${due}`,
  reviewRecorded: (due) => `recorded, next review ${due}`,
  reviewRefusal: {
    noBlock: 'No learning block running: review not saved.',
    confidenceInvalid: 'confidence must be an integer from 1 to 5.',
    itemMissing: 'item is missing.',
    actionInvalid: 'action must be add or result.',
    recalledInvalid: 'recalled must be true or false.',
    kindInvalid: 'kind must be one of fact, term, vocab, misconception, procedure.',
    invalidFile:
      'The reviews file is not valid JSON. It was left unchanged: fix or remove it, then try again.',
    duplicate: (item) => `"${item}" is already in the review queue.`,
    unknownItem: (item) => `"${item}" is not in the review queue: add it first (action add).`,
  },
  rulesTemplate: ruleFile(
    'Teaching rules',
    'Edit this list to change how the tutor teaches. The tutor reads it at the start of each block. Topic rules add to it.',
    [
      'One task per message, short.',
      'Do not mention unrelated projects.',
      "Every new idea gets an analogy from the learner's world (from \"About me\") and its link to the previous idea, and says where the analogy breaks.",
      'Show a small diagram when structure matters.',
      'Every step ends in something concrete the learner can do or see.',
      'The learner does the work, the tutor reviews; the tutor does not do the work for them.',
      'Start with the due reviews, before any new material.',
    ],
  ),
  typeQuestion:
    'Which learning type is this topic? code, concept, language, method, math, or a word of your own.',
  typeRules: {
    code: ruleFile(
      'Topic rules: code',
      'Edit this list to change how the tutor teaches this topic. It is read at the start of each block.',
      [
        'The learner types the code; the tutor reviews it and does not write it for them.',
        'Compiler and runtime errors are teaching moments: read them together, line by line.',
        'Every step ends in something that runs.',
        'Before each code sample, say which concept it shows.',
      ],
    ),
    concept: ruleFile(
      'Topic rules: concept',
      'Edit this list to change how the tutor teaches this topic. It is read at the start of each block.',
      [
        'Start with a diagram of the idea.',
        'Give a counter-example: a case where the idea does not hold.',
        'The learner explains the idea back in their own words before the next one.',
        'Connect the idea to a system the learner already knows.',
      ],
    ),
    language: ruleFile(
      'Topic rules: language',
      'Edit this list to change how the tutor teaches this topic. It is read at the start of each block.',
      [
        'Teach in small portions: three to five new items per step.',
        'Recall before re-reading: ask for the items first.',
        'Prefer example sentences over word lists.',
        'Keep writing systems apart (for example kana and kanji) and say which one is in use.',
        'Add every new item to the review queue.',
      ],
    ),
    method: ruleFile(
      'Topic rules: method',
      'Edit this list to change how the tutor teaches this topic. It is read at the start of each block.',
      [
        'Give one short definition, then apply it to a real case from the learner\'s own work.',
        'Challenge decisions: ask why, for example "why is this a Must?".',
        'End with edge cases and when not to use the method.',
      ],
    ),
    math: ruleFile(
      'Topic rules: math',
      'Edit this list to change how the tutor teaches this topic. It is read at the start of each block.',
      [
        'Show a worked example first, then the learner solves a similar one alone.',
        'Classify each mistake (sign, algebra, concept, notation, and so on).',
        'Ask for the reasoning, not only the result.',
        'Write formulas in plain Unicode or simple ASCII.',
      ],
    ),
  },
  customTypeRules: ruleFile(
    'Topic rules: custom type',
    "This is a custom learning type. Derive 3 to 6 teaching rules that fit it, ask the learner to confirm them in one line, then write them into this file's list.",
    [],
  ),
  profileTemplate: [
    '---',
    'type: note',
    'last_checked: never',
    '---',
    '',
    '# Learner profile',
    '',
    '<!-- summary:start -->',
    '<!-- summary:end -->',
    '',
    '## Summary',
    '',
    'Filled in by the analysis after each block.',
    '',
    '## About me',
    '',
    '## What works',
    '',
    '## Recurring problems',
    '',
  ].join('\n'),
  parkingTemplate: [
    '---',
    'type: note',
    '---',
    '',
    '# Parking lot',
    '',
    'Thoughts parked with `park: …` during a block. Append-only.',
    '',
  ].join('\n'),
  analysisBrief: (brief) =>
    [
      "You evaluate a finished learning block. Write in the language of the learner's prompts.",
      '',
      `Block id: ${brief.blockId}. Topic: ${brief.topic}. Period: ${brief.from} to ${brief.to}.`,
      `Learning type of this block: ${brief.learningType ?? 'not set'}.`,
      '',
      'Read first:',
      `1. The log of this block: ${brief.files.log}. Evaluate only lines with this blockId. "type":"prompt" are the learner's original inputs. "type":"observation" and "type":"progress" come from the tutor.`,
      `2. The learner profile: ${brief.files.profile}.`,
      `3. The concept state of the topic: ${brief.files.topic}.`,
      `4. The last reports of this topic, newest first: ${brief.files.earlier.join(', ') || 'none yet'}.`,
      `5. The review queue of this topic: ${brief.files.reviews}. Read only.`,
      '',
      'Tasks:',
      "- Check every tutor observation against the original prompt it quotes (evidence). State explicitly where an observation looks wrong or biased, e.g. \"understood\" although the learner asked a follow-up question.",
      '- Name patterns that recur across blocks, and what works.',
      `- Update ${brief.files.profile}: the section between the markers summary:start and summary:end (at most 15 lines), plus "What works" and "Recurring problems". Keep the frontmatter, set last_checked to ${brief.day}.`,
      '  Group "What works" and "Recurring problems" by learning type: a learner-wide summary first, then one subsection per learning type that has had blocks, named by the type slug.',
      '- Name the review items that keep failing (from the review queue above). Never edit the reviews file: the mod owns it.',
      `- Update ${brief.files.topic} the same way (create it if it is missing, with frontmatter like the profile): concept state, summary, open misconceptions with next check.`,
      `- Write the report to ${brief.files.report} (short: course of the block, findings, cross-check, open points).`,
      '- Re-read a file before writing it if it may have changed. Write only the three files named above.',
      '- Do not carry over secrets or sensitive personal data.',
      '',
      'Answer: at most five lines of summary.',
    ].join('\n'),
};

const DE: Strings = {
  commandDescription: 'Lernblock starten (learning-tunnel): /learn <Thema> [Minuten] · /learn stop',
  usage: 'Benutzung: /learn <Thema> [Minuten] · /learn stop · /learn profile · /learn compare <Pfad>',
  noBlockRunning: 'Kein Lernblock läuft.',
  blockEndedReply: 'Block beendet. Die Auswertung läuft im Hintergrund.',
  paneTitle: 'Tunnel',
  paneNoBlock: 'Kein Lernblock in dieser Sitzung.',
  paneStartHint: 'Start: /learn <Thema> [Minuten]',
  stageStart: 'Start',
  chainEmpty: '(noch leer)',
  startRitual: (topic, minutes, until) =>
    [
      `Lernblock „${topic}“ läuft ${minutes} min, bis ${until}.`,
      'Musik an. Kopf leeren: alles, was dich beschäftigt, als `park: …`-Zeilen. Dann Ziel des Blocks in einem Satz.',
    ].join('\n'),
  firstBlockLine: 'In einem oder zwei Sätzen: Was kannst du schon gut? Dein Tutor zieht daraus Analogien.',
  statusLine: (topic, minutesLeft) =>
    minutesLeft === null ? `${topic} · Blockende` : `${topic} · noch ${minutesLeft} min`,
  statusText: (topic, minutesLeft, stage, goal) =>
    minutesLeft === null
      ? `Lernblock „${topic}“ ist beendet. Die Auswertung läuft oder ist fertig.`
      : `Lernblock „${topic}“: noch ${minutesLeft} min, Etappe: ${stage}, Ziel: ${goal ?? 'noch offen'}.`,
  paneTopic: (topic) => `Thema: ${topic}`,
  paneGoal: (goal) => `Ziel: ${goal ?? '(noch offen)'}`,
  paneEnded: 'Blockende',
  paneTimeLeft: (minutes) => `Restzeit: ${minutes} min`,
  paneStage: (stage) => `Etappe: ${stage}`,
  paneChain: (chain) => `Konzeptkette: ${chain}`,
  paneParked: (count) => `Parkplatz: ${count} geparkt`,
  paneAnalysis: 'Auswertung:',
  blockEndedToast: 'Blockende',
  parkedToast: 'geparkt',
  analysisReadyToast: 'Auswertung fertig',
  analysisFailedToast: 'Auswertung konnte nicht starten',
  analysisDescription: (topic) => `Lernblock-Auswertung ${topic}`,
  exitRitual: (topic, chain) =>
    [
      `Der Lernblock „${topic}“ ist beendet. Konzeptkette dieses Blocks: ${chain}.`,
      'Stelle dem Nutzer drei Abruffragen zu den Konzepten dieses Blocks. Schließe mit einer Zeile: hier steigst du nächstes Mal ein.',
      'Führe keine neuen Konzepte ein.',
    ].join('\n'),
  observeTransfer:
    'Wendet der Lernende eine Idee auf einen neuen Fall an, halte es mit learn_observe fest: transfer-succeeded, wenn es klappt, transfer-failed, wenn nicht.',
  paneReviewsDue: (count) => `Wiederholungen fällig: ${count}`,
  radarAxis: {
    retention: 'Behalten',
    focus: 'Fokus',
    accuracy: 'Genauigkeit',
    curiosity: 'Neugier',
    transfer: 'Transfer',
    analogy: 'Analogie-Reaktion',
    persistence: 'Ausdauer',
    calibration: 'Kalibrierung',
  },
  radarTitle: (who, day, blocks) => `${who} · ${day} · letzte ${blocks} Blöcke`,
  radarLearner: 'Lernende',
  radarLearnerA: 'Lernende A',
  radarLearnerB: 'Lernende B',
  radarCompare: (a, b) => `${a} vs. ${b}`,
  profileWritten: (svgPath) => `Profilkarte geschrieben: ${svgPath}`,
  profileTableHead: '| Achse | Wert | n |',
  compareDone: (mine, theirs, svgPath) =>
    `Verglichen: ${mine} mit ${theirs}. Überlagerung geschrieben: ${svgPath}\nGrößte Unterschiede (${mine} | ${theirs}):`,
  compareDifference: (label, mine, theirs, difference) => `- ${label}: ${mine} | ${theirs} (Δ ${difference})`,
  compareNone: 'Keine Achse hat auf beiden Seiten einen Wert.',
  compareRefusal: {
    unreadable: (path) => `${path} lässt sich nicht lesen. Relative Pfade beziehen sich auf den Speicherordner, ~ auf den Home-Ordner.`,
    notCard: (path) => `${path} ist keine Lernprofil-Karte.`,
    schemaVersion: (found, ours) => `Vergleich nicht möglich: Schema-Version ${String(found)} weicht von ${ours} ab.`,
    formula: (found, ours) =>
      `Vergleich nicht möglich: Formel-Version ${String(found)} weicht von ${ours} ab. Beide Karten müssen dieselbe Formel nutzen.`,
  },
  reviewHeading:
    'Fällige Wiederholungen. Zuerst fragen, eine nach der anderen, vor neuem Stoff. Bevor du verrätst, ob eine Antwort stimmt, frag: „Wie sicher bist du, 1–5?“ Dann mit learn_review festhalten (action result, recalled true oder false, confidence 1 bis 5):',
  reviewAdded: (due) => `hinzugefügt, fällig ${due}`,
  reviewRecorded: (due) => `festgehalten, nächste Wiederholung ${due}`,
  reviewRefusal: {
    noBlock: 'Kein Lernblock läuft: Wiederholung nicht gespeichert.',
    confidenceInvalid: 'confidence muss eine ganze Zahl von 1 bis 5 sein.',
    itemMissing: 'item fehlt.',
    actionInvalid: 'action muss add oder result sein.',
    recalledInvalid: 'recalled muss true oder false sein.',
    kindInvalid: 'kind muss eines von fact, term, vocab, misconception, procedure sein.',
    invalidFile:
      'Die Wiederholungsdatei ist kein gültiges JSON. Sie blieb unverändert: korrigiere oder entferne sie, dann erneut versuchen.',
    duplicate: (item) => `„${item}“ steht schon in der Wiederholungsliste.`,
    unknownItem: (item) => `„${item}“ steht nicht in der Wiederholungsliste: erst mit action add anlegen.`,
  },
  rulesTemplate: ruleFile(
    'Lehrregeln',
    'Diese Liste bestimmt, wie der Tutor lehrt. Der Tutor liest sie zu Beginn jedes Blocks. Themenregeln ergänzen sie.',
    [
      'Eine Aufgabe pro Nachricht, kurz.',
      'Keine anderen Projekte erwähnen.',
      'Jede neue Idee bekommt eine Analogie aus deiner Welt („Über mich“) und den Bezug zur vorigen Idee, und sie sagt, wo die Analogie nicht mehr trägt.',
      'Ein kleines Diagramm zeigen, wenn Struktur zählt.',
      'Jeder Schritt endet mit etwas Konkretem, das du tun oder sehen kannst.',
      'Du arbeitest, der Tutor prüft; der Tutor macht die Arbeit nicht für dich.',
      'Mit den fälligen Wiederholungen beginnen, vor neuem Stoff.',
    ],
  ),
  typeQuestion:
    'Welcher Lerntyp ist das Thema? code, concept, language, method, math oder ein eigenes Wort.',
  typeRules: {
    code: ruleFile(
      'Themenregeln: code',
      'Diese Liste bestimmt, wie der Tutor dieses Thema lehrt. Sie wird zu Beginn jedes Blocks gelesen.',
      [
        'Der Lernende tippt den Code; der Tutor prüft ihn und schreibt ihn nicht für ihn.',
        'Compiler- und Laufzeitfehler sind Lernmomente: gemeinsam lesen, Zeile für Zeile.',
        'Jeder Schritt endet mit etwas, das läuft.',
        'Vor jedem Codebeispiel sagen, welches Konzept es zeigt.',
      ],
    ),
    concept: ruleFile(
      'Themenregeln: concept',
      'Diese Liste bestimmt, wie der Tutor dieses Thema lehrt. Sie wird zu Beginn jedes Blocks gelesen.',
      [
        'Mit einem Diagramm der Idee beginnen.',
        'Ein Gegenbeispiel zeigen: ein Fall, in dem die Idee nicht gilt.',
        'Der Lernende erklärt die Idee in eigenen Worten zurück, bevor es weitergeht.',
        'Die Idee mit einem System verbinden, das der Lernende schon kennt.',
      ],
    ),
    language: ruleFile(
      'Themenregeln: language',
      'Diese Liste bestimmt, wie der Tutor dieses Thema lehrt. Sie wird zu Beginn jedes Blocks gelesen.',
      [
        'In kleinen Portionen lehren: drei bis fünf neue Elemente pro Schritt.',
        'Abruf vor Wiederlesen: die Elemente zuerst abfragen.',
        'Beispielsätze vor Wortlisten.',
        'Schriftsysteme getrennt halten (etwa Kana und Kanji) und sagen, welches gerade gilt.',
        'Jedes neue Element in die Wiederholungsliste aufnehmen.',
      ],
    ),
    method: ruleFile(
      'Themenregeln: method',
      'Diese Liste bestimmt, wie der Tutor dieses Thema lehrt. Sie wird zu Beginn jedes Blocks gelesen.',
      [
        'Eine kurze Definition geben, dann auf einen echten Fall aus der eigenen Arbeit anwenden.',
        'Entscheidungen hinterfragen: nachfragen, warum, z. B. „Warum ist das ein Must?“',
        'Mit Randfällen enden und damit, wann man die Methode nicht einsetzt.',
      ],
    ),
    math: ruleFile(
      'Themenregeln: math',
      'Diese Liste bestimmt, wie der Tutor dieses Thema lehrt. Sie wird zu Beginn jedes Blocks gelesen.',
      [
        'Zuerst ein durchgerechnetes Beispiel zeigen, dann löst der Lernende ein ähnliches allein.',
        'Jeden Fehler einordnen (Vorzeichen, Algebra, Konzept, Notation und so weiter).',
        'Nach der Begründung fragen, nicht nur nach dem Ergebnis.',
        'Formeln in einfachem Unicode oder ASCII schreiben.',
      ],
    ),
  },
  customTypeRules: ruleFile(
    'Themenregeln: eigener Lerntyp',
    'Dies ist ein eigener Lerntyp. Leite 3 bis 6 Lehrregeln ab, die dazu passen, lass den Lernenden sie mit einem Satz bestätigen und schreibe sie dann in die Liste dieser Datei.',
    [],
  ),
  profileTemplate: [
    '---',
    'type: note',
    'last_checked: never',
    '---',
    '',
    '# Lernerprofil',
    '',
    '<!-- summary:start -->',
    '<!-- summary:end -->',
    '',
    '## Kurzfassung',
    '',
    'Wird nach jedem Block von der Auswertung gefüllt.',
    '',
    '## Über mich',
    '',
    '## Was wirkt',
    '',
    '## Wiederkehrende Probleme',
    '',
  ].join('\n'),
  parkingTemplate: [
    '---',
    'type: note',
    '---',
    '',
    '# Parkplatz',
    '',
    'Gedanken, die während eines Blocks mit `park: …` geparkt wurden. Nur anhängen.',
    '',
  ].join('\n'),
  analysisBrief: (brief) =>
    [
      'Du wertest einen abgeschlossenen Lernblock aus. Schreibe in der Sprache der Prompts des Lernenden.',
      '',
      `Block-Id: ${brief.blockId}. Thema: ${brief.topic}. Zeitraum: ${brief.from} bis ${brief.to}.`,
      `Lernart dieses Blocks: ${brief.learningType ?? 'noch nicht festgelegt'}.`,
      '',
      'Lies zuerst:',
      `1. Das Log dieses Blocks: ${brief.files.log}. Nur Zeilen mit dieser blockId auswerten. "type":"prompt" sind die Originaleingaben des Lernenden. "type":"observation" und "type":"progress" stammen vom Tutor.`,
      `2. Das Lernerprofil: ${brief.files.profile}.`,
      `3. Den Konzeptstand des Themas: ${brief.files.topic}.`,
      `4. Die letzten Berichte zu diesem Thema, neueste zuerst: ${brief.files.earlier.join(', ') || 'noch keine'}.`,
      `5. Die Wiederholungsliste dieses Themas: ${brief.files.reviews}. Nur lesen.`,
      '',
      'Aufgaben:',
      '- Prüfe jede Tutor-Beobachtung gegen den Originalprompt, auf den sie sich bezieht (beleg). Schreibe ausdrücklich, wo die Beobachtung falsch oder gefärbt wirkt, z. B. „verstanden“, obwohl der Lernende nachgefragt hat.',
      '- Benenne Muster, die über Blöcke hinweg wiederkehren, und was wirkt.',
      `- Aktualisiere ${brief.files.profile}: den Abschnitt zwischen den Markern summary:start und summary:end (höchstens 15 Zeilen), dazu „Was wirkt“ und „Wiederkehrende Probleme“. Frontmatter erhalten, last_checked auf ${brief.day} setzen.`,
      '  Gruppiere „Was wirkt“ und „Wiederkehrende Probleme“ nach Lernart: zuerst eine Zusammenfassung über alle Blöcke des Lernenden, dann je ein Unterabschnitt pro Lernart, die schon Blöcke hatte, benannt nach dem Slug der Lernart.',
      '- Benenne die Wiederholungs-Einträge, die immer wieder scheitern (aus der Wiederholungsliste oben). Bearbeite die Wiederholungsdatei nie: sie gehört dem Mod.',
      `- Aktualisiere ${brief.files.topic} genauso (lege die Datei an, falls sie fehlt, mit Frontmatter wie das Lernerprofil): Konzeptstand, Kurzfassung, offene Fehlvorstellungen mit nächster Prüfung.`,
      `- Schreibe den Bericht nach ${brief.files.report} (kurz: Verlauf, Befunde, Gegenprüfung, offene Punkte).`,
      '- Lies eine Datei vor dem Schreiben neu, wenn sie sich geändert haben könnte. Schreibe nur die drei genannten Dateien.',
      '- Übernimm keine Secrets und keine sensiblen Personendaten.',
      '',
      'Antwort: höchstens fünf Zeilen Zusammenfassung.',
    ].join('\n'),
};

export function strings(lang: Lang): Strings {
  return lang === 'de' ? DE : EN;
}

/** The locale variables the mod reads, in the order they count. */
export type LocaleEnv = { LC_ALL?: string; LC_MESSAGES?: string; LANG?: string };

const LANGUAGE_WORDS: Record<string, Lang> = {
  en: 'en',
  english: 'en',
  de: 'de',
  german: 'de',
  deutsch: 'de',
};

/** `de`, `German`, `de_DE.UTF-8`: the first word of a language name or locale. */
function languageOf(value: string | undefined): Lang | undefined {
  if (value === undefined) return undefined;
  const word = value.trim().toLowerCase().split(/[\s_\-.(]/)[0] ?? '';
  return LANGUAGE_WORDS[word];
}

/** The first non-empty locale variable decides: `de*` is German, anything else English. */
function localeLanguage(env: LocaleEnv): Lang {
  const value = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find(
    (candidate) => candidate !== undefined && candidate.trim() !== '',
  );
  return value !== undefined && value.trim().toLowerCase().startsWith('de') ? 'de' : 'en';
}

/**
 * The language of the texts. An explicit `en` or `de` setting wins. `auto` takes Claude Code's
 * language setting if it names one, then the locale, then English.
 */
export function detectLanguage(setting: string, claudeLanguage: string | undefined, env: LocaleEnv): Lang {
  if (setting === 'en' || setting === 'de') return setting;
  return languageOf(claudeLanguage) ?? localeLanguage(env);
}
