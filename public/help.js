// "How to play" sheet, opened from the ? button on the phone.
const HELP_HTML = `
<h2>How to play 🎄</h2>
<p>Christmas Categories is Scattergories with a holiday twist. Come up with answers that start with the round's letter. The catch: <b>if anyone else writes the same answer, nobody scores for it.</b></p>

<h3>The goal</h3>
<p>Score the most points over 3 rounds. Each round has one letter and 8 Christmas categories.</p>

<h3>Each round</h3>
<ol>
  <li><b>Letter reveal.</b> Everyone sees the round's letter.</li>
  <li><b>Answer time (2 minutes).</b> Type an answer for each category. Every answer has to start with the letter. A leading "the / a / an" is ignored, so "The Grinch" works for G <i>or</i> T. Answers save automatically.</li>
  <li><b>Finished early?</b> Once all 8 are filled in, tap <i>I'm finished</i>. That cuts everyone's clock down to 15 seconds, so don't tap it unless you mean it.</li>
  <li><b>Review.</b> The game walks through the categories one at a time and shows everyone's answers. Each category stays up for up to 60 seconds, or until every player taps <i>Ready for next</i>.</li>
  <li><b>Scoreboard</b> between rounds. The next round begins once every player taps <i>Ready</i>, so nobody gets a head start. A winner is crowned after round 3.</li>
</ol>

<h3>Scoring</h3>
<ul class="pts">
  <li><b>+1 point</b> for an answer that starts with the letter and that nobody else matched.</li>
  <li><b>0 points</b> if another player wrote the same answer. Everyone who matched loses it. Capitals, punctuation, spaces and a trailing "s" are ignored, so "Candy Canes" and "candy cane" match.</li>
  <li><b>0 points</b> for the wrong letter, or for no answer.</li>
  <li><b>0 points</b> if the group vetoes it (see below).</li>
</ul>
<p>Each category is worth 1 point at most, so a round is worth up to 8.</p>

<h3>Vetoes (the group is the judge)</h3>
<p>There's no host to rule on answers. During review, tap 👎 on any answer that doesn't fit the category. If <b>more than half of the other players</b> veto an answer, it scores 0. You can't veto your own answer. Tapping again takes your veto back.</p>

<h3>Tips</h3>
<ul>
  <li>Obvious answers get cancelled. Go a little more creative than the first thing that comes to mind.</li>
  <li>But it still has to fit the category, or you'll get vetoed.</li>
  <li>If your screen locks or you refresh, you rejoin automatically and keep your answers.</li>
  <li>Once someone taps <b>ALL PLAYERS READY</b> the game is locked and no one new can join until the next game. Max 12 players, at least 2 to start.</li>
</ul>

<div class="ways">
<h3>Ways to play</h3>

<h4><span class="tag">A</span>Phones only (no TV)</h4>
<ol>
  <li>One person opens the game on their phone and taps <b>Start a new game</b>.</li>
  <li>Their lobby shows a <b>4-letter room code</b>, a QR code and a <i>Share invite</i> button.</li>
  <li>Everyone else scans that QR, or goes to the site's <b>/play</b> page and types the code, then picks a name and elf.</li>
  <li>When everyone's in, anyone taps <b>ALL PLAYERS READY</b>. Each phone shows the letter, the timer, the categories and the review.</li>
</ol>

<h4><span class="tag">B</span>With a TV or big screen, starting from the TV</h4>
<ol>
  <li>Open the site's main page on the TV and choose <b>Host game</b>.</li>
  <li>The TV shows a QR code and a room code. Everyone scans it with their phone and joins.</li>
  <li>The TV shows the letter, a big timer and the categories, then walks through every answer.</li>
</ol>

<h4><span class="tag">C</span>Start on phones, add a TV later</h4>
<ol>
  <li>Start the game on a phone as in option A.</li>
  <li>Open the site's main page on the TV and choose <b>Join game</b>.</li>
  <li>Type the room code. The TV becomes the scoreboard for that game. You can do this before the game starts or in the middle of it.</li>
  <li>Not working? Check the code, or tap <i>Back to start</i> on the TV and try again.</li>
</ol>

<h4><span class="tag">D</span>Ways to mix up the rules</h4>
<p>These are house rules you can agree on. The game doesn't enforce them.</p>
<ul>
  <li><b>Teams:</b> two or three people share one phone and one set of answers. Great for families with kids who don't have phones.</li>
  <li><b>Strict judges:</b> veto anything that's a stretch. Good for competitive groups.</li>
  <li><b>Easygoing:</b> only veto answers that are clearly wrong. Good for a relaxed party.</li>
  <li><b>Speed round:</b> agree that the first person to hit <i>I'm finished</i> wins a bonus, such as picking the next song.</li>
  <li><b>Silly answers only:</b> agree that the funniest answer, not the most correct one, earns a bonus.</li>
</ul>
</div>
`;

export function openHelp() {
  if (document.querySelector(".modal")) return;
  const m = document.createElement("div");
  m.className = "modal";
  m.innerHTML = `<div class="sheet"><button class="hbtn xbtn" aria-label="Close">✕</button>${HELP_HTML}<button class="btn gold" id="hclose" style="margin-top:18px">Got it</button></div>`;
  const close = () => {
    m.remove();
    document.body.style.overflow = "";
  };
  m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest(".xbtn") || e.target.id === "hclose") close();
  });
  document.body.style.overflow = "hidden";
  document.body.appendChild(m);
  m.scrollTop = 0;
}
