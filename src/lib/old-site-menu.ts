/**
 * The first articles were copied together with the old website's side menu.
 * The files keep it, as part of the preserved source; the page leaves it out.
 */
const MENU = [
  "introduction", "1.TV.Program", "2.Questionnaire", "3. Information",
  "4. Article and Knowledge", "5. Discussion", "6. Schedule", "7. Member",
  "8. History", "9. Alternative School", "10. answer & Letter", "11. art & movie",
  "12. Webboard", "13. midnight's report", "14. midnight's special", "15. psychology",
  "16.link", "17. criticism", "18. creativity", "19.art link", "HOME", "WEBBOARD", "reporter",
];

/** Removes the menu only where all of its lines follow each other, in order. */
export function withoutOldSiteMenu(content: string): string {
  if (!content.includes(MENU[1])) return content;
  const lines = content.split(/\r?\n/);
  for (let start = 0; start < lines.length; start++) {
    let at = start;
    let found = 0;
    while (at < lines.length && found < MENU.length) {
      const line = lines[at].trim();
      if (line === MENU[found]) found++;
      else if (line !== "" || found === 0) break;
      at++;
    }
    if (found === MENU.length) {
      lines.splice(start, at - start);
      return lines.join("\n");
    }
  }
  return content;
}
