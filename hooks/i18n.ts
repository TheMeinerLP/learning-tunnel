import type { Lang } from '../types';

// Every user-facing text lives in one table per language. Model-facing text (tool refusals,
// the tutor section) and internal identifiers stay in English.

export type AnalysisBrief = {
  blockId: string;
  topic: string;
  from: string;
  to: string;
  day: string;
  files: { log: string; profile: string; topic: string; report: string; earlier: readonly string[] };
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
  profileTemplate: string;
  parkingTemplate: string;
  analysisBrief: (brief: AnalysisBrief) => string;
};

const EN: Strings = {
  commandDescription: 'Start a learning block (learning-tunnel): /learn <topic> [minutes] · /learn stop',
  usage: 'Usage: /learn <topic> [minutes] · /learn stop',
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
  rulesTemplate: [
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
      '',
      'Read first:',
      `1. The log of this block: ${brief.files.log}. Evaluate only lines with this blockId. "type":"prompt" are the learner's original inputs. "type":"observation" and "type":"progress" come from the tutor.`,
      `2. The learner profile: ${brief.files.profile}.`,
      `3. The concept state of the topic: ${brief.files.topic}.`,
      `4. The last reports of this topic, newest first: ${brief.files.earlier.join(', ') || 'none yet'}.`,
      '',
      'Tasks:',
      "- Check every tutor observation against the original prompt it quotes (evidence). State explicitly where an observation looks wrong or biased, e.g. \"understood\" although the learner asked a follow-up question.",
      '- Name patterns that recur across blocks, and what works.',
      `- Update ${brief.files.profile}: the section between the markers summary:start and summary:end (at most 15 lines), plus "What works" and "Recurring problems". Keep the frontmatter, set last_checked to ${brief.day}.`,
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
  usage: 'Benutzung: /learn <Thema> [Minuten] · /learn stop',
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
  rulesTemplate: [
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
      '',
      'Lies zuerst:',
      `1. Das Log dieses Blocks: ${brief.files.log}. Nur Zeilen mit dieser blockId auswerten. "type":"prompt" sind die Originaleingaben des Lernenden. "type":"observation" und "type":"progress" stammen vom Tutor.`,
      `2. Das Lernerprofil: ${brief.files.profile}.`,
      `3. Den Konzeptstand des Themas: ${brief.files.topic}.`,
      `4. Die letzten Berichte zu diesem Thema, neueste zuerst: ${brief.files.earlier.join(', ') || 'noch keine'}.`,
      '',
      'Aufgaben:',
      '- Prüfe jede Tutor-Beobachtung gegen den Originalprompt, auf den sie sich bezieht (beleg). Schreibe ausdrücklich, wo die Beobachtung falsch oder gefärbt wirkt, z. B. „verstanden“, obwohl der Lernende nachgefragt hat.',
      '- Benenne Muster, die über Blöcke hinweg wiederkehren, und was wirkt.',
      `- Aktualisiere ${brief.files.profile}: den Abschnitt zwischen den Markern summary:start und summary:end (höchstens 15 Zeilen), dazu „Was wirkt“ und „Wiederkehrende Probleme“. Frontmatter erhalten, last_checked auf ${brief.day} setzen.`,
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
