# Tasmee (تسميع)

Tasmee is a web app for testing your Quran memorization. You recite from memory, and it reveals each word as you say it and marks the words you miss. *Tasmee* means reciting to someone who checks you.

This report explains how it works and why it was built this way. You don't need to be a programmer to follow most of it.

**Use it now:** <https://abenr2009-cad.github.io/Tasmee/>  
**iPhone app:** download `Tasmee.ipa` from [Releases](../../releases)

## Contents

1. [Running the app](#1-running-the-app)
2. [What it does](#2-what-it-does)
3. [How it fits together](#3-how-it-fits-together)
4. [Getting the Quran text](#4-getting-the-quran-text)
5. [Pairing the two spellings](#5-pairing-the-two-spellings)
6. [Listening to the reciter](#6-listening-to-the-reciter)
7. [Finding mistakes](#7-finding-mistakes)
8. [The tests](#8-the-tests)
9. [Finding an ayah](#9-finding-an-ayah)
10. [Progress](#10-progress)
11. [The moving background](#11-the-moving-background)
12. [How it was checked](#12-how-it-was-checked)
13. [Privacy](#13-privacy)
14. [Limits](#14-limits)
15. [Changing things](#15-changing-things)

## 1. Running the app

**In a browser:** open <https://abenr2009-cad.github.io/Tasmee/>.

**On an iPhone:** `Tasmee.ipa` is unsigned, so install it with a sideloading tool such as SideDock or Sideloadly, using your own Apple ID. It needs iOS 16.4 or later.

**From the source code on your computer:**

You need Python 3, an internet connection, and Chrome or Edge.

1. Double-click `start.bat`, or run `python server.py`.
2. The app opens at <http://localhost:4173>. If it opens in another browser, copy the address into Chrome or Edge.
3. Allow the microphone when asked.

Close the black window to stop the app.

**Why not just open `index.html`?** Browsers block parts of the app when it is opened directly as a file. `server.py` is a small program that serves the files to your own computer, and only to your own computer.

## 2. What it does

| Screen | Purpose |
|---|---|
| **Recite** | Recite any passage with the text hidden. Mistakes are marked and scored. |
| **Test** | Four kinds of test on any mix of juz and surahs. |
| **Find** | Say or type a few Arabic words to see which ayah they are from. |
| **Progress** | Daily streak, accuracy, history and the ayahs that need review. |

Recite has two modes:

- **Listen to me** uses the microphone.
- **Self-check** needs no microphone. You reveal each word yourself and mark the ones you missed.

Keyboard shortcuts on the Recite screen: `Space` starts, stops or reveals the next word, `H` gives a hint, and `M` marks a missed word in Self-check.

## 3. How it fits together

The app is plain HTML, CSS and JavaScript. It uses no framework and has no build step, so the files you see are exactly what the browser runs.

```
Your voice
   │
   ▼
speech.js      turns sound into Arabic words (using the browser)
   │
   ▼
matcher.js     compares them with the expected words  ◄── quran.js (the text)
   │
   ▼
recite.js      reveals words, marks mistakes, gives a score
   │
   ▼
store.js       saves the result in your browser
```

| File | Job |
|---|---|
| `index.html` | The structure of the page |
| `styles.css` | Colours, layout, light and dark mode, animation |
| `js/main.js` | Starts the app, switches screens, runs Find and Progress |
| `js/quran.js` | Loads the text, pairs the spellings, measures how alike two words are |
| `js/speech.js` | Controls the browser's speech recognition |
| `js/matcher.js` | Follows the reciter and finds mistakes |
| `js/recite.js` | The Recite screen, audio and ayah meanings |
| `js/quiz.js` | The tests and the juz and surah picker |
| `js/store.js` | Saves scores and works out what needs review |
| `js/backdrop.js` | The moving pages behind the app |
| `js/dom.js` | Small helpers for creating page elements |
| `server.py`, `start.bat` | Serve and open the app |
| `tests.html` | Automatic checks |
| `ios/` | The iPhone app |
| `.github/workflows/` | Builds the iPhone app and publishes the website |

## 4. Getting the Quran text

The Quran text was not typed by hand or written by AI. The app downloads it from the [AlQuran Cloud](https://alquran.cloud/api) service.

It downloads two versions:

- **Uthmani script**, which is what you see on the page.
- **Simple plain text**, with everyday spelling and no vowel marks, which is used for comparing.

Both are saved in the browser after the first visit, so they only download once.

The service places the basmalah inside the first ayah of most surahs. It is a numbered ayah only in Al-Fatihah, so the app removes it from the others and shows it as a heading. At-Tawbah has none.

Other content is loaded only when you ask for it:

- Recitation by Mishary Alafasy, from the Islamic Network audio service.
- English meanings, from the Saheeh International translation.

## 5. Pairing the two spellings

Speech recognition writes everyday Arabic, but the page shows Uthmani script. The two do not always divide words the same way. For example, one written word in the Uthmani script can be two words in everyday spelling:

| Uthmani | Everyday |
|---|---|
| `يَـٰٓأَيُّهَا` (one word) | `يا أيها` (two words) |

So the app cannot simply match word 1 with word 1. For each ayah it does this:

1. **Simplify both versions.** It removes vowel marks and treats forms such as `أ إ آ ٱ` as the same letter.
2. **Try the possible pairings.** One shown word may pair with one, two or three plain words, or two shown words may pair with one.
3. **Keep the pairing with the smallest total difference.** This technique is called *dynamic programming*: it builds the best answer for the whole ayah from the best answers for its beginnings.

**Opening letters** such as `الم` are recited by name (*alif, lam, meem*), so the app accepts the letter names too.

## 6. Listening to the reciter

`speech.js` uses the Web Speech API, the speech recognition built into the browser, set to Arabic.

It gives two kinds of result:

- **Interim results** arrive while you are still speaking and may change. The app uses them to reveal words quickly, but never to mark a mistake.
- **Final results** arrive after a short pause. Only these count towards your score.

For each final result the browser may offer up to four guesses. The app keeps the one that fits the passage best. Browsers also stop listening after a silence, so the app restarts recognition until you press Stop.

### On the iPhone app

The iPhone app shows the same web pages, but browser speech recognition does not work inside apps. `ios/Tasmee/SpeechListener.swift` uses Apple's speech recognition instead, and `native-speech.js` presents it to the web app in the same form as the browser's. Everything after that step is shared.

A pause of 1.2 seconds counts as the end of a phrase. The app also carries the Quran text inside it, so Self-check and the tests work offline.

## 7. Finding mistakes

This is the heart of the app, in `matcher.js`. It keeps track of the next expected word and compares it with what it heard.

### Deciding if two words are the same

Speech recognition is not perfect, so asking for an exact match would be unfair. The app instead measures the *distance* between two words: how much must change to turn one into the other.

| Change | Cost |
|---|---|
| Letters that are easily confused, such as `س` and `ص` | 0.4 |
| Adding or removing `ا`, `و` or `ي` | 0.5 |
| Any other letter | 1 |
| Adding or removing a `و` at the start | 1.5 |

Words match when they are identical, or when the distance is less than 20% of the length of the longer word. Longer words are therefore allowed a little more difference.

This still separates words that look alike. `عليم` and `حليم` have a distance of 1, but four letters allow less than 0.8, so they are treated as different.

### When the words stop matching

The app looks a few words ahead, both in the text and in what it heard, for the nearest place where they agree again. What lies between tells it what happened:

| Expected | Heard | Result |
|---|---|---|
| A B C D | A **C D** | B was **skipped** |
| A B C D | A **X** C D | B was **wrong** |
| A B C D | A B **A B** C D | A phrase was repeated, which is **not a mistake** |

If it finds no match, it stays where it is and asks you to try again. If you then say the right word, it is marked as **corrected**.

Seeking refuge (*a'udhu billah...*) and the basmalah before a passage are ignored, because they are not part of the ayahs being tested.

### The score

Accuracy is the share of words with no problem. Wrong, skipped, corrected and hinted words all count against it.

## 8. The tests

You can tick any mix of juz and surahs. The app combines them, and an ayah in both is counted once.

| Test | What you do |
|---|---|
| **Continue the recitation** | You are given one ayah and recite up to three that follow |
| **What comes next?** | Choose the next ayah from four |
| **Missing word** | Choose the word that fills the gap |
| **Name the surah** | Choose the surah an ayah is from |

**Spreading out the rounds.** You choose how many times to be tested, up to 100 or the number of possible starting places. Purely random choices could bunch together, so the app divides your selection into equal stretches, picks one random place from each, then shuffles the order.

**Keeping it fair.** Some ayahs appear more than once in the Quran. Where possible, the app avoids starting from one of these, because more than one answer could be correct. Audio and meanings are also locked until you finish a round.

**Stopping early.** Pressing **I can't continue** counts the remaining words of that round as missed.

**Wrong choices.** In the multiple-choice tests, most wrong answers come from nearby ayahs or your selection, so they are harder to rule out.

## 9. Finding an ayah

The app builds an index, like the one at the back of a book, that lists the ayahs containing each word and each pair of neighbouring words.

Rare words count for more than common ones, and pairs count for more than single words. The eight ayahs with the highest totals are shown.

## 10. Progress

Scores are kept in the browser's local storage. There is no account.

Each ayah has a weakness value:

- After each recitation, the old value is halved and the share of words you missed is added.
- A wrong answer in a multiple-choice test adds 0.3.

Ayahs with the highest values appear under **Needs review**. Because the value halves each time, reciting an ayah well gradually removes it from the list.

## 11. The moving background

`backdrop.js` shows twelve faded Quran pages, drawn from the same downloaded text. The set is placed on the page twice, one after the other. When the first copy has scrolled past, the animation returns to the start, and because the copies are identical you don't see a jump.

- On the Recite screen, the background avoids the surah you are reciting, so it cannot reveal the answer.
- The button at the top right pauses it.
- It stays still if your device is set to reduce motion.

## 12. How it was checked

Open <http://localhost:4173/tests.html> while the app is running to repeat the automatic checks.

| Check | Result |
|---|---|
| Text loaded | 114 surahs, 6,236 ayahs, 77,430 words |
| Displayed text is the same as the downloaded text | Passed for every ayah |
| A perfect recitation gives no mistakes | Passed for every ayah |
| One dropped word is noticed | 3,988 of 3,990 ayahs with at least eight words |
| Repeated phrases, opening letters, unrelated speech | Passed |

The checks found a real fault. At first, about 2% of dropped words were missed, because a small word such as `في` could be absorbed into the word beside it. The matcher now checks whether the second word fits just as well alone.

The screens were also tried in a browser at computer and phone sizes, including a full six-round test in Self-check.

**Not yet checked:** these results use simulated speech, meaning text given directly to the matcher. Accuracy with a real voice has not been measured.

## 13. Privacy

- Your scores stay in your browser.
- The app does not record or save your voice.
- Chrome and Edge usually send microphone audio to Google or Microsoft to recognise it, and the iPhone may send it to Apple. Self-check avoids this.
- The app contacts AlQuran Cloud for text and meanings, the Islamic Network for audio, and Google Fonts for its lettering.

## 14. Limits

- **It does not check tajweed or vowels.** It checks which words were said, not how they were pronounced. It does not replace a teacher.
- **Recognition is general Arabic.** It was not trained on Quran recitation, so slow or melodic recitation may be misheard.
- **It needs the internet** for listening, audio and meanings.
- **Progress stays on one device.** The website and the iPhone app keep separate scores.
- **Clearing your browser data** also clears your progress.

The biggest improvement would be a speech model trained on Quran recitation. Only `speech.js` would need replacing, because the rest of the app just needs a list of words.

## 15. Changing things

| To change | Edit |
|---|---|
| How strict matching is | `0.2` in `limit`, in `js/matcher.js`. Lower is stricter. |
| Which letters count as similar | `CONFUSABLE` in `js/quran.js` |
| The reciter | `audioUrl` in `js/quran.js` |
| Questions in the multiple-choice tests | `LENGTH` in `js/quiz.js` |
| Colours | The top of `styles.css` |
| Background speed and faintness | `.drift` and `#backdrop` in `styles.css` |

After changing the matching, run `tests.html` again.

To try the matcher without a microphone, open <http://localhost:4173/?debug>, then enter this in the browser console:

```js
tasmee.hear(['بسم الله الرحمن الرحيم'], true)
```

## Publishing changes

- Pushing to `main` updates the website and makes a test build of the iPhone app under **Actions**.
- Pushing a version tag, such as `git tag v1.0.1` then `git push origin v1.0.1`, puts the iPhone app on the Releases page. Change `MARKETING_VERSION` in `ios/project.yml` first.

## Credits

- Quran text and meanings: AlQuran Cloud
- English meanings: Saheeh International
- Recitation: Mishary Rashid Alafasy, through the Islamic Network
- Fonts: Amiri Quran and Readex Pro
- Built with Claude Code
