# Yearly prayer times for the Brunei prayer clock

Instructions for any coding agent (or person) who prepares the next year's file.

## The job

Every December the Ministry of Religious Affairs (KHEU) publishes next year's
calendar, "Taqwim". Turn it into one text file, `brunei-YEAR.txt`, check it, and
put it where the clock downloads from. The clock does the rest.

- The clock is an ESP32-C3 with a small screen, running `brunei_prayer_times.ino`.
  The owner keeps that sketch. It is not in this repository.
- Once a day it asks for `BRUNEI_TIMES_URL` + `brunei-YEAR.txt` for the current
  year, and in December also for the next year. `BRUNEI_TIMES_URL` is a setting
  near the top of the sketch. If it is empty, the clock downloads nothing.
  It points at the top folder of the GitHub repository `sljtech/PrayerTimes`:
  `https://raw.githubusercontent.com/sljtech/PrayerTimes/HEAD/`
- The clock cannot sign in, so the address must be readable by anyone.
- Without a file for the year, it uses the newest year it has, or the 2027 times
  built into the sketch. Those are at most about 1 minute off in other years. So
  **a missing file does little harm, and a wrong file does a lot. If in doubt, stop.**

## Files here

| File | Use |
|---|---|
| `brunei-2027.txt` | The 2027 times, and the example to compare with |
| `make-brunei-file.js` | Reads the calendar PDF and makes the file |
| `check-brunei-file.py` | Checks the file with the clock's rules and compares it with last year's |
| `read-kheu-times.js` | Reads the times table on KHEU's website, as a second source |

## Steps

1. **Find the calendar.** The 2027 one was at
   `https://www.mora.gov.bn/wp-content/uploads/2026/12/Taqwim-2027.pdf`. Try the
   same address for the new year with upload months 10, 11 and 12, then look for
   "Taqwim" on https://www.mora.gov.bn/. Only use a PDF from mora.gov.bn. If it is
   not out yet, try again a week later.
2. **Make the file.** In a browser, open https://www.mora.gov.bn/, paste
   `make-brunei-file.js` into the console, then run
   `await makeBruneiFile('/wp-content/uploads/2027/12/Taqwim-2028.pdf', 2028)`.
   With a downloaded PDF, run `node make-brunei-file.js Taqwim-2028.pdf 2028`.
   The script stops with an error when something looks different. Find out why.
   Do not loosen a check just to get past it.
3. **Check it:** `python3 check-brunei-file.py brunei-2028.txt brunei-2027.txt`
   It must end with `OK`. Most times change by 0 and some by 1 minute.
4. **Compare by eye with the PDF:** 1 January, 28 February to 1 March, the 15th
   to 17th of two months, 31 December, and the first day of Ramadan and Syawal.
   Read the page itself, not the text taken from it.
5. **Publish it** only with the owner's approval. Add it next to the older files
   and keep those. Then open the public address while signed out and run
   `check-brunei-file.py` on what comes back.
6. Tell the owner what changed: how many times moved, and the dates of Ramadan
   and Syawal. The clock needs no re-flash and picks the file up within a day.

If the clock's own rules ever need to change, they are in `parseBruneiYear()` in
the sketch. Change `check-brunei-file.py` to match.

## The file

```
BRUNEI-TIMES 1
YEAR 2027
M 20261211 7 1448 30
D 0101 0505 0628 1225 1546 1819 1933
END 92c27a36
```

- `M`: an Islamic month. First day, month number (1 = Muharram), Islamic year,
  length. The first one contains 1 January, the last one contains 31 December.
  They follow each other without gaps. All `M` lines come before the `D` lines.
- `D`: a day (month and day), then Subuh, Syuruk, Zohor, Asar, Maghrib, Isyak as
  24-hour times. Every day of the year, in order, with 29 February in leap years.
- `END`: CRC-32 of everything above it, in hexadecimal, counting line ends as a
  single `\n`. After fixing a line by hand, run `check-brunei-file.py` with
  `--fix-checksum`.
- At most 20000 bytes, plain ASCII. Comments and blank lines are not allowed.

The clock refuses the whole file if any line breaks these rules, or if a time is
more than 5 minutes from the built-in 2027 times.

## Districts

The file holds the times for **Brunei-Muara**. The clock adds the rest:

| District | Minutes added |
|---|---|
| Brunei-Muara | 0 |
| Temburong | 0 |
| Tutong | 1 |
| Belait | 3 |

The website says the same. Check that the new calendar still does. If it changed,
`districtMinutes()` in the sketch must change too, which needs a re-flash.

## Islamic months

They come from the small Islamic day numbers in the PDF: a month starts where the
number is 1. The last month runs into the next calendar, so its length is not
known. The script writes 29, and the clock works out a 30th day by itself.

Ramadan, Syawal and Zulhijjah can move by a day when the moon is sighted. If KHEU
announces a different date, correct the `M` lines on both sides of it, run
`--fix-checksum`, check, and publish again. The clock takes the corrected file the
next day. The owner can also shift the Islamic date on the clock's setup page.

## What the PDF looks like (2027)

- 14 pages: two opening pages, then January to December. Each month page is real
  text, not a picture.
- 8 times a day: Imsak, Suboh, Syuruk, Doha, Zohor, Asar, Maghrib, Isyak. The clock
  does not use Imsak and Doha. Hours are written in 12-hour style without am/pm.
- The second half of a month is often drawn before the first half, and **the day
  numbers and the times do not always use the same order** (March and December
  2027). The script picks the order in which the times change smoothly.
- Bold times in Ramadan are drawn twice.
- The Islamic day numbers use a font without normal letters: code 0x13 is 0,
  0x14 is 1, and so on. A new PDF may use other codes. Then the Islamic days no
  longer count up, and the script stops.

## Mistakes made the first time

- **"KHEU has no 2027 times."** Wrong. The website's table stopped at 31 December
  2026, but the calendar PDF with all of 2027 was already online. Look for the PDF.
- **Trusting the homepage widget.** When its table has no row for today, it shows
  an older day's times under today's date, and even older ones while it loads. Use
  it only after checking which date its row belongs to.
- **Copying long tables by hand** or from chat output. One wrong character got
  through. Move data as files and compare checksums.
- **Assuming every page has the same order.** See March above.
- The website's table has a few typing errors of its own. The PDF wins.

## How this was tested

`make-brunei-file.js` gave the same 2027 file, with the same checksum, as a
separate earlier extraction from the PDF. The clock's reading, saving and refusing
of files was tested on a computer with imitation hardware, including a made-up
leap year, missing files and damaged files.
