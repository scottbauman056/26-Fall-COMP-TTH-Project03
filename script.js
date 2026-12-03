const testWrapper = document.querySelector(".test-wrapper");
const testArea = document.querySelector("#test-area");
// I kept the passage's element so that new passages can be put into it
const originTextBox = document.querySelector("#origin-text p");
// using let here instead of const, since a new passage is loaded on every Start Over
let originText = originTextBox.innerHTML;
const resetButton = document.querySelector("#reset");
const theTimer = document.querySelector(".timer");
const sourceAuthor = document.querySelector("#source-author");
const sourceTitle = document.querySelector("#source-title");
const wpmDisplay = document.querySelector("#wpm");
const errorDisplay = document.querySelector("#errors");
const scoreList = document.querySelector("#score-list");

// Visual state machine: the test wrapper's border is always in exactly one
// of these four states. spellCheck() moves it between them on every key
// release, and reset() sends it back to grey:
//   grey  -> blue or red   on the first key, depending on whether it's correct
//   blue  -> red           when a typo appears
//   red   -> blue          once the typo is deleted
//   blue  -> green         when the whole passage matches (the test is over)
//   any   -> grey          when Start Over is clicked
// Each state is set with an inline style (testWrapper.style.borderColor),
// which overrides the grey border in style.css. An inline style suits this
// because the color changes on the fly while the user types
const borderWaiting = "#808080";    // grey - test hasn't started
const borderMatching = "#4A90E2";   // blue - text matches so far
const borderError = "#E53935";      // red - typo
const borderComplete = "#4CAF50";   // green - test complete

// I pulled opening lines from public domain novels (Project Gutenberg) with
// no &, <, or > in any of them, since innerHTML would turn those into
// codes like &amp; and the typed text could never match
const passages = [
    {
        text: "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.",
        author: "Jane Austen",
        title: "Pride and Prejudice"
    },
    {
        text: "You will rejoice to hear that no disaster has accompanied the commencement of an enterprise which you have regarded with such evil forebodings. I arrived here yesterday, and my first task is to assure my dear sister of my welfare and increasing confidence in the success of my undertaking.",
        author: "Mary Shelley",
        title: "Frankenstein"
    },
    {
        text: "The Time Traveller (for so it will be convenient to speak of him) was expounding a recondite matter to us. His grey eyes shone and twinkled, and his usually pale face was flushed and animated. The fire burned brightly, and the soft radiance of the incandescent lights in the lilies of silver caught the bubbles that flashed and passed in our glasses.",
        author: "H. G. Wells",
        title: "The Time Machine"
    },
    {
        text: "Call me Ishmael. Some years ago--never mind how long precisely--having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation.",
        author: "Herman Melville",
        title: "Moby-Dick"
    },
    {
        text: "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, 'and what is the use of a book,' thought Alice 'without pictures or conversation?'",
        author: "Lewis Carroll",
        title: "Alice's Adventures in Wonderland"
    }
];

let currentPassage = -1;    // index of the passage on screen (-1 before the first one loads)
let timerInterval;          // id from setInterval that I used to stop the timer
let timerRunning = false;
let testComplete = false;
let startTime;              // Date when typing started
let elapsedTime = 0;        // milliseconds since typing started
let errorCount = 0;
// This checks whether the text matched on the last check. A mistake is only counted
// when the text goes from matching to not matching, so that typing more while
// it's already wrong doesn't keep adding to the count
let wasMatching = true;


// Add leading zero to numbers 9 or below (purely for aesthetics):
function leadingZero(time) {
    if (time <= 9) {
        time = "0" + time;
    }
    return time;
}


// Run a standard minute/second/hundredths timer:
function runTimer() {
    // The time comes from the clock instead of counting how many times this
    // has run since setInterval can run late and the timer would drift eventually.
    // Subtracting one Date from another gives the milliseconds between them
    elapsedTime = new Date() - startTime;

    const minutes = Math.floor(elapsedTime / 60000);
    const seconds = Math.floor(elapsedTime / 1000) % 60;
    const hundredths = Math.floor(elapsedTime / 10) % 100;

    theTimer.innerHTML = leadingZero(minutes) + ":" + leadingZero(seconds) + ":" + leadingZero(hundredths);
}


// Calculate and show words per minute:
// WPM = (total characters / 5) / (total seconds / 60)
function updateWpm() {
    const totalSeconds = elapsedTime / 1000;
    let wpm = 0;

    // Stays 0 until time has passed to avoid dividing by 0 and creating a black hole
    if (totalSeconds > 0) {
        wpm = Math.round((testArea.value.length / 5) / (totalSeconds / 60));
    }

    wpmDisplay.innerHTML = wpm;
    return wpm;
}


// Match the text entered with the provided text on the page:
function spellCheck() {
    // Only set to check while a test is running to skip stray key releases
    // before the test starts (like tabbing into the box) and after it's
    // finished, so a finished test can't save its score twice
    if (!timerRunning) {
        return;
    }

    // Accuracy check: compares everything typed so far to the same-length
    // slice of the passage. substring(0, n) returns the passage's first n
    // characters, where n is how many characters have been typed.
    // Example, with the passage "Call me Ishmael." and "Call mi" typed:
    //   textEntered.length               -> 7
    //   originText.substring(0, 7)       -> "Call me"
    //   "Call mi" === "Call me"          -> false, so there's a typo
    // Comparing the whole typed text, not just the last key, means a mistake
    // anywhere keeps the test marked wrong until it's fixed. === makes the
    // match exact, including capitals, spaces, and punctuation
    const textEntered = testArea.value;
    const originTextMatch = originText.substring(0, textEntered.length);

    // Checked in this order: the full passage first (finished), then the
    // same-length slice (correct so far) and anything else is counted as a typo
    if (textEntered === originText) {
        // State: green - test complete
        clearInterval(timerInterval);
        timerRunning = false;
        testComplete = true;
        // One last update so the timer shows the exact finish time
        runTimer();
        testWrapper.style.borderColor = borderComplete;
        // Locked until Start Over, so that the text can't be changed and "finished" again
        testArea.readOnly = true;
        saveScore(updateWpm(), theTimer.innerHTML);
    } else {
        if (textEntered === originTextMatch) {
            // State: blue - correct so far
            testWrapper.style.borderColor = borderMatching;
            wasMatching = true;
        } else {
            // State: red - typo somewhere in what's been typed
            testWrapper.style.borderColor = borderError;
            if (wasMatching) {
                errorCount++;
                errorDisplay.innerHTML = errorCount;
                wasMatching = false;
            }
        }
        updateWpm();
    }
}


// Start the timer:
function start() {
    // Only starts on the first key press and not again once the test is finished
    if (!timerRunning && !testComplete) {
        timerRunning = true;
        startTime = new Date();
        timerInterval = setInterval(runTimer, 10);
    }
}


// This function loads a random passage and its source:
function loadRandomPassage() {
    let newPassage;

    // Set up to pick again if it lands on the passage already showing
    // so that Start Over always shows a different passage
    do {
        newPassage = Math.floor(Math.random() * passages.length);
    } while (newPassage === currentPassage);

    currentPassage = newPassage;
    originText = passages[currentPassage].text;
    originTextBox.innerHTML = originText;
    sourceAuthor.innerHTML = passages[currentPassage].author;
    sourceTitle.innerHTML = passages[currentPassage].title;
}


// Top three scores, saved in localStorage:
function loadScores() {
    // localStorage only stores strings, so the scores are saved as JSON.
    // getItem returns null before the first score is saved, so it falls back to an empty array
    return JSON.parse(localStorage.getItem("topScores")) || [];
}

function saveScore(wpm, time) {
    const topScores = loadScores();
    topScores.push({ wpm: wpm, time: time });

    // Highest WPM kept first, then only the top three are kept
    topScores.sort(function (a, b) {
        return b.wpm - a.wpm;
    });
    localStorage.setItem("topScores", JSON.stringify(topScores.slice(0, 3)));

    showScores();
}

function showScores() {
    const topScores = loadScores();
    scoreList.innerHTML = "";

    // Always shows three places, with dashes for any scores that aren't filled yet
    for (let i = 0; i < 3; i++) {
        let scoreText = "---";
        if (topScores[i]) {
            scoreText = topScores[i].wpm + " WPM (" + topScores[i].time + ")";
        }

        // Create the list item then put the score's text inside it and add it to the list
        const scoreItem = document.createElement("li");
        scoreItem.appendChild(document.createTextNode(scoreText));
        scoreList.appendChild(scoreItem);
    }
}


// Reset everything:
function reset() {
    clearInterval(timerInterval);
    timerRunning = false;
    testComplete = false;
    elapsedTime = 0;
    errorCount = 0;
    wasMatching = true;

    testArea.value = "";
    testArea.readOnly = false;
    theTimer.innerHTML = "00:00:00";
    wpmDisplay.innerHTML = 0;
    errorDisplay.innerHTML = 0;
    // State: back to grey - waiting for the next test
    testWrapper.style.borderColor = borderWaiting;

    loadRandomPassage();
}


// Event listeners for keyboard input and the reset button:
testArea.addEventListener("keydown", start, false);
testArea.addEventListener("keyup", spellCheck, false);
resetButton.addEventListener("click", reset, false);


// When the page loads the page shows a random passage and any saved scores
loadRandomPassage();
showScores();
