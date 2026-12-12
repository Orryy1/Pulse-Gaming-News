/** Reframe the supplied topic without asserting a result, a test or an audience reaction. */
export function titleArrangements(baseTitle: string, gameTitle: string): string[] {
  const clean = baseTitle.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 100 || /[<>]/.test(clean)) return [];
  const game = gameTitle.replace(/\s+/g, " ").trim();
  const variants = new Set<string>();
  function offer(text: string) {
    if (text !== clean && text.length <= 100 && !/[<>]/.test(text)) variants.add(text);
  }

  // Move a format label behind its subject. Leave uncertainty markers in their original position.
  const label = clean.match(/^(Official Reveal|Official Trailer|Patch Notes|Review|News):\s+(.+)$/i);
  if (label) offer(label[2] + " | " + label[1]);
  if (game && game.length <= 40 && !/[;|—–\r\n]/.test(gameTitle)) {
    const rest = clean.slice(game.length);
    const startsWithGame = clean.slice(0, game.length).toLowerCase() === game.toLowerCase();
    const topic = rest.replace(/^(?:\s*[:|]\s*|\s+)/, "");
    if (startsWithGame && topic && /^(\s|:|\|)/.test(rest) &&
        (/^\s*[:|]/.test(rest) || (/^[\p{Lu}\d]/u.test(topic) && !/^(is|has|gets|will|was|could|might|can|to|of|for|and|in|on)\b/i.test(topic)))) {
      offer(game + " | " + topic);
      offer(topic + " | " + game);
    } else if (!clean.toLowerCase().includes(game.toLowerCase())) {
      offer(game + " | " + clean);
      offer(clean + " | " + game);
    }
  }
  if (!/pulse gaming/i.test(clean)) offer(clean + " | Pulse Gaming");
  return [...variants].slice(0, 3);
}
