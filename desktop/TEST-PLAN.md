# Sonare web & desktop test plan

Every test is listed here by ID; `scripts/check-test-plan.mjs` (run before `npm test`) fails if a test and
this plan disagree. `WEB-*` tests run in the `web` vitest project (jsdom, browser build); `DSK-*` tests run
in the `desktop` project (Neutralino window build, with `@neutralinojs/lib` replaced by an in-memory
file system from `test/helpers/fakeNeutralino.ts`).

No test talks to a real server: `VITE_API_BASE` points at `http://api.sonare.test` and msw fails any
request a test did not mock (`test/helpers/server.ts`).

## `test/app/position.test.tsx`

| ID             | Use case                                                            |
| :------------- | :------------------------------------------------------------------ |
| `WEB-PERF-001` | position ticks re-render the progress display but not the song rows |
| `WEB-PERF-002` | a real change (pausing) still reaches the rows                      |

## `test/app/queue.test.tsx`

| ID              | Use case                                                                                                       |
| :-------------- | :------------------------------------------------------------------------------------------------------------- |
| `WEB-QUEUE-001` | playing a song from a list queues the list and starts that song                                                |
| `WEB-QUEUE-002` | playing a single song jumps to it if queued, otherwise puts it first                                           |
| `WEB-QUEUE-003` | counts a play from the live playback position                                                                  |
| `WEB-QUEUE-004` | the web app always syncs in Online Mode                                                                        |
| `WEB-QUEUE-005` | next walks forward and stops at the end when repeat is off                                                     |
| `WEB-QUEUE-006` | repeat all wraps from the last song to the first                                                               |
| `WEB-QUEUE-007` | repeat cycles off → all → one → off                                                                            |
| `WEB-QUEUE-008` | previous restarts the song after 3 seconds, and goes back before that                                          |
| `WEB-QUEUE-009` | skip-to-previous always changes song, however far in                                                           |
| `WEB-QUEUE-010` | a finished song advances to the next one                                                                       |
| `WEB-QUEUE-011` | with repeat one, a finished song plays again from the start                                                    |
| `WEB-QUEUE-012` | seeking by fraction clamps to the track and uses the live duration                                             |
| `WEB-QUEUE-013` | shuffle reorders the queue: the current song first, then every other song once                                 |
| `WEB-QUEUE-014` | turning shuffle off keeps the shuffled order and carries on from the current song                              |
| `WEB-QUEUE-015` | play next puts a song right after the current one                                                              |
| `WEB-QUEUE-016` | play next moves a song that is already queued instead of duplicating it; the playing song says Already playing |
| `WEB-QUEUE-017` | add to queue appends new songs and skips ones already there                                                    |
| `WEB-QUEUE-018` | removing a song before the current one keeps the same song playing                                             |
| `WEB-QUEUE-019` | removing the playing song hands over to the one after it                                                       |
| `WEB-QUEUE-020` | removing the playing last song falls back to the new last song                                                 |
| `WEB-QUEUE-021` | reordering keeps the playing song playing and ignores invalid moves                                            |
| `WEB-QUEUE-022` | clear upcoming keeps everything up to the current song                                                         |
| `WEB-QUEUE-023` | play next on an empty queue makes it the only song                                                             |
| `WEB-QUEUE-024` | an album or playlist Shuffle button turns shuffle on and starts the list shuffled                              |
| `WEB-QUEUE-025` | the same song twice in a list plays twice, from the start each time                                            |
| `WEB-QUEUE-026` | the engine is told what plays next by itself, and that nothing does on repeat one                              |
| `WEB-QUEUE-027` | when the engine moves on by itself, the queue follows without loading the song again                           |
| `WEB-QUEUE-028` | the last song asks once for similar songs, adds the new ones, and they play next                               |
| `WEB-QUEUE-029` | nothing is asked for with Autoplay off, on repeat all (until it is off), or for a song on the device           |
| `WEB-QUEUE-030` | an answer that arrives after another song was picked is dropped                                                |
| `WEB-QUEUE-031` | the "Added to queue" toast counts only songs that really went in, and says when none did                       |
| `WEB-QUEUE-032` | starting another list offers Undo, which brings the old queue back at its song and position                    |
| `WEB-QUEUE-033` | no Undo for another song of the same list, and none once another song has started                              |
| `WEB-QUEUE-034` | a long track played again starts where it was left and says so; Start over goes back to 0:00                   |
| `WEB-QUEUE-035` | ordinary songs always start from 0, and a long next song is not prepared for a gapless start                   |
| `WEB-QUEUE-036` | starting playback with Sonare muted says so; Unmute turns it back up; not again for a while                    |
| `WEB-QUEUE-037` | Clear says how many songs went, and Undo puts them back after the playing song                                 |
| `WEB-QUEUE-038` | a song that fails is skipped by itself, three in a row at most; one that plays resets the count                |
| `WEB-QUEUE-039` | songs that fail before their part-way start is heard still count as failures in a row                          |
| `WEB-QUEUE-040` | a song that fails before its part-way start is heard is no listen; one that was heard still is                 |
| `WEB-P2-001`    | removing a queued song offers Undo, which puts it back where it was                                            |

## `test/components/layout.test.tsx`

| ID               | Use case                                                                                        |
| :--------------- | :---------------------------------------------------------------------------------------------- |
| `WEB-LAYOUT-001` | takes no space until a song is chosen, then shows it with play/pause                            |
| `WEB-LAYOUT-002` | play is disabled while loading and reads "Pause" while playing                                  |
| `WEB-LAYOUT-003` | transport buttons drive the queue and show shuffle / repeat state                               |
| `WEB-LAYOUT-004` | shows position and duration, and seeks from the waveform                                        |
| `WEB-LAYOUT-005` | a playback error replaces the artist line and offers a retry                                    |
| `WEB-LAYOUT-006` | mute, unmute and the volume slider                                                              |
| `WEB-LAYOUT-007` | opens the queue panel and links to lyrics, equalizer and the full-screen player                 |
| `WEB-LAYOUT-008` | the mini player opens now-playing from its body, but not from its buttons                       |
| `WEB-LAYOUT-009` | the phone tab bar and tablet rail use one order and names, and highlight the section you are in |
| `WEB-P2-027`     | nav links carry aria-current="page" on the open page; the open playlist row highlights          |
| `WEB-LAYOUT-010` | typing stores the query and jumps to the search page; clearing empties it                       |
| `WEB-LAYOUT-011` | spaces alone do not leave the page; Enter does                                                  |
| `WEB-LAYOUT-012` | "/" and Ctrl+K focus the search, but not while typing elsewhere                                 |
| `WEB-LAYOUT-013` | a guest gets no extra sign-in prompts in the sidebar, and "New playlist" asks for an account    |
| `WEB-LAYOUT-014` | lists the signed-in user's playlists with kind and size                                         |
| `WEB-LAYOUT-015` | with no playlists yet it says so                                                                |
| `WEB-P2-030`     | with no playlists the sidebar empty state offers New playlist                                   |
| `WEB-LAYOUT-016` | creating a playlist names it and opens it; a failure stays in the dialog to fix or try again    |
| `WEB-LAYOUT-017` | collapses to an icon rail with tooltips, and counts running downloads                           |
| `WEB-LAYOUT-018` | shows how many plays are waiting to sync                                                        |
| `WEB-LAYOUT-019` | summarises the queue, shows the current song, played songs and what comes next                  |
| `WEB-LAYOUT-020` | clicking an upcoming song plays it; its X removes it without playing                            |
| `WEB-LAYOUT-021` | dragging a row onto another moves it                                                            |
| `WEB-P2-008`     | Alt+Arrow keys on a focused upcoming row reorder it in the queue                                |
| `WEB-P2-009`     | upcoming and played rows are buttons that play their song                                       |
| `WEB-P2-010`     | the mini player body is a link to now-playing; its buttons do not navigate                      |
| `WEB-LAYOUT-022` | Clear drops upcoming songs; with none left it says so                                           |
| `WEB-P2-029`     | an empty queue shows the empty state and Browse goes home                                       |
| `WEB-LAYOUT-023` | saves the queue as the next "Queue N" playlist and opens it                                     |
| `WEB-LAYOUT-024` | a guest is asked to sign in first; an empty queue cannot be saved                               |
| `WEB-LAYOUT-025` | the phone sheet has its own play button and a close button                                      |
| `WEB-LAYOUT-026` | Space plays or pauses from anywhere, but not while typing                                       |
| `WEB-LAYOUT-027` | a clicked button does not swallow Space; a Tab-focused one keeps it                             |
| `WEB-LAYOUT-028` | arrows seek 10 seconds; a quick double press changes song                                       |
| `WEB-LAYOUT-029` | up and down change the volume by 5%; modified keys are left alone                               |
| `WEB-LAYOUT-030` | with nothing playing the arrows do not seek                                                     |
| `WEB-LAYOUT-031` | a guest sees Sign in; a signed-in user sees their initial; both reach settings                  |
| `WEB-LAYOUT-032` | picks the desktop, tablet or phone shell by width, and drops chrome on now-playing              |
| `WEB-LAYOUT-033` | Ctrl+Q toggles the queue, Escape closes it, Ctrl+B collapses the sidebar                        |
| `WEB-LAYOUT-034` | Escape leaves a full-screen page, going home when there is no history                           |
| `WEB-LAYOUT-035` | shows toasts and lets them be dismissed                                                         |
| `WEB-LAYOUT-036` | "Add to playlist" opens the playlist picker for the playing song                                |
| `WEB-LAYOUT-037` | a guest pressing "Add to playlist" is asked to create an account first                          |
| `WEB-LAYOUT-039` | suggestions show once typing pauses; arrows and Enter or a click pick one                       |
| `WEB-LAYOUT-040` | upcoming list keeps a minimum usable height and content scrolls                                 |
| `WEB-LAYOUT-041` | lists saved YouTube playlists after user playlists with cloud badge and owner                   |
| `WEB-LAYOUT-042` | a toast with a button runs it once and closes                                                   |
| `WEB-LAYOUT-043` | with no network the status says "No internet" and a banner says what still works                |
| `WEB-LAYOUT-044` | the offline banner shows over every screen until the connection returns                         |
| `WEB-LAYOUT-045` | the sidebar orders its sections Home, Search, Library, Playlists                                |
| `WEB-LAYOUT-046` | in Hindi the saved queue is named "क़तार N"; English "Queue N" names are not counted             |
| `WEB-LAYOUT-047` | an open menu keeps the arrows and Space even when it was opened with the mouse                  |

## `test/components/get-app-reminder.test.tsx`

| ID               | Use case                                                                              |
| :--------------- | :------------------------------------------------------------------------------------ |
| `WEB-GETAPP-001` | an Android phone is offered the APK a moment after the first song starts              |
| `WEB-GETAPP-002` | Windows gets the .exe and Linux the AppImage; macOS, iOS and ChromeOS see nothing     |
| `WEB-GETAPP-003` | "Not now" closes it for this visit; the next visit shows it again                     |
| `WEB-GETAPP-004` | downloading closes it for this visit only                                             |
| `WEB-GETAPP-005` | the shell shows it on app pages, but not over the full-screen player or account forms |
| `WEB-GETAPP-006` | a signed-in account that uses an app never sees it, and that is remembered            |
| `WEB-GETAPP-007` | signed in without the app, or when the server cannot say, it still shows              |
| `WEB-GETAPP-008` | signing in to an account that uses an app takes it away                               |
| `WEB-GETAPP-009` | blocked storage still lets it show and close                                          |
| `WEB-GETAPP-010` | nothing is offered before the first song of the visit starts                          |

## `test/components/update-notice.test.tsx`

| ID            | Use case                                                                          |
| :------------ | :-------------------------------------------------------------------------------- |
| `WEB-UPD-001` | on opening, a newer build pops up its changes; Download starts it and opens About |
| `WEB-UPD-002` | "Later" closes it and keeps the red dot; it asks once per launch                  |
| `WEB-UPD-003` | up to date: no popup and no dot; the profile button says nothing extra            |
| `WEB-UPD-004` | the profile button carries the dot and says an update is available                |
| `WEB-UPD-005` | Offline mode and the browser build never check                                    |

## `test/components/music.test.tsx`

| ID              | Use case                                                                                     |
| :-------------- | :------------------------------------------------------------------------------------------- |
| `WEB-MUSIC-001` | resolves server artwork on the API origin at a size that fits                                |
| `WEB-MUSIC-002` | shows the image once loaded and falls back to the gradient when it fails                     |
| `WEB-MUSIC-003` | the equalizer bars say whether audio is playing                                              |
| `WEB-MUSIC-004` | a genre card links to its page, or acts as a button, with a cycling colour                   |
| `WEB-MUSIC-005` | shows title, artist, album, duration and where it plays from                                 |
| `WEB-MUSIC-006` | one click anywhere on the row plays it; a double-click plays it once                         |
| `WEB-MUSIC-007` | the current song is marked, and its bars follow play/pause                                   |
| `WEB-MUSIC-008` | the heart saves a favourite without playing the song                                         |
| `WEB-MUSIC-009` | shows download progress, then "On this device" once saved locally                            |
| `WEB-MUSIC-010` | remove and add-to-playlist buttons act without playing the song                              |
| `WEB-MUSIC-011` | play next and add to queue go to the player and close the menu                               |
| `WEB-MUSIC-012` | go to album and go to artist open those pages                                                |
| `WEB-MUSIC-013` | a signed-in user adds the song to one of their playlists                                     |
| `WEB-MUSIC-014` | "New playlist…" creates a synced playlist named by the user and adds the song                |
| `WEB-MUSIC-015` | cancelling the new-playlist prompt creates nothing                                           |
| `WEB-MUSIC-016` | a guest choosing "Add to playlist" is asked to create an account                             |
| `WEB-MUSIC-017` | offers Download, Pause or Delete depending on the download state, and hides Download offline |
| `WEB-MUSIC-018` | for several songs, only list actions are offered                                             |
| `WEB-MUSIC-019` | Escape and a click outside close the menu                                                    |
| `WEB-P2-005`    | opening the menu focuses its first item; arrows, Home and End move between items             |
| `WEB-P2-006`    | closing the menu gives focus back to the button that opened it                               |
| `WEB-P2-007`    | at phone width the menu is a bottom sheet; tapping the scrim closes it                       |
| `WEB-MUSIC-020` | deleting a playlist from its own page asks first, deletes it and leaves the page             |
| `WEB-MUSIC-021` | a song walks Download → progress (click pauses) → resume → downloaded (confirm deletes)      |
| `WEB-MUSIC-022` | explains when a deleted download could only be removed from the list                         |
| `WEB-MUSIC-023` | nothing to download for local files, or offline without a download                           |
| `WEB-MUSIC-024` | downloading an album queues its server songs and says how many                               |
| `WEB-MUSIC-025` | shows the remaining count, the running progress, and "Downloaded" when all are saved         |
| `WEB-MUSIC-026` | hidden offline with nothing downloaded, and for lists of only local files                    |
| `WEB-MUSIC-027` | marks played bars up to the playhead and reports the position                                |
| `WEB-MUSIC-028` | arrow keys jump 5 seconds, within the track                                                  |
| `WEB-MUSIC-029` | scrubbing previews the time and seeks once on release                                        |
| `WEB-MUSIC-030` | without a seek handler it is a picture, not a control                                        |
| `WEB-MUSIC-031` | lists of your own songs show your play count, and the artist where a song has no album       |
| `WEB-MUSIC-035` | catalog lists (search, albums, artists) have no PLAYS column                                 |
| `WEB-MUSIC-032` | a guest who signs in from "Add to playlist" gets the playlist picker for that song           |
| `WEB-MUSIC-033` | the menu adds and removes a single song as a favourite                                       |
| `WEB-MUSIC-034` | the favourite heart is shown at every width                                                  |
| `WEB-MUSIC-036` | the row's buttons (favourite, more options, remove, add) don't play the song                 |
| `WEB-MUSIC-037` | a large cover asks for the largest thumbnail, and falls back to the small one if that fails  |

## `test/components/ui.test.tsx`

| ID           | Use case                                                                             |
| :----------- | :----------------------------------------------------------------------------------- |
| `WEB-UI-001` | a button runs its handler, and not when disabled                                     |
| `WEB-UI-020` | a disabled button looks it: dimmed, no glow, no hover or press                       |
| `WEB-UI-002` | an icon button is named by its label, with a shorter tooltip and shortcut when given |
| `WEB-UI-003` | exposes its range and value to assistive tech                                        |
| `WEB-UI-004` | arrow, page, home and end keys move by step and commit each change                   |
| `WEB-UI-005` | dragging follows the pointer live and commits once on release                        |
| `WEB-UI-006` | a vertical fader reads bottom as minimum                                             |
| `WEB-UI-007` | double-click resets to the default value                                             |
| `WEB-UI-008` | a disabled or read-only slider ignores input and is not focusable                    |
| `WEB-UI-009` | a switch reports its state and asks for the opposite on click                        |
| `WEB-UI-010` | a segmented control marks the chosen option and reports clicks                       |
| `WEB-P2-026` | an active IconButton is pressed; a plain action is not a toggle                      |
| `WEB-P2-034` | Button with `to` renders a link with the pill classes and navigates                  |
| `WEB-UI-011` | menu items run their action; disabled ones do not                                    |
| `WEB-UI-012` | a field is a labelled text input that passes typing through                          |
| `WEB-UI-013` | an empty state shows its title, description and action                               |
| `WEB-UI-014` | a toast shows only while visible and can be dismissed                                |
| `WEB-UI-015` | appears after a short hover delay with its shortcut, and goes on leaving             |
| `WEB-UI-016` | moving straight to the next control shows its tooltip at once                        |
| `WEB-UI-017` | follows a label change live (Play turns into Pause)                                  |
| `WEB-UI-018` | touch never shows it; Escape and pressing the control hide it                        |
| `WEB-UI-019` | changing screen hides it                                                             |

## `test/components/errorBoundary.test.tsx`

| ID            | Use case                                                                       |
| :------------ | :----------------------------------------------------------------------------- |
| `WEB-ERR-001` | catches a child render error, reports it, and shows Reload + Go home           |
| `WEB-ERR-002` | Reload calls window.location.reload once                                       |
| `WEB-ERR-003` | resets and re-renders the children when the route path changes                 |
| `WEB-ERR-004` | a stale chunk error reloads once; a repeat within 10 s shows the error instead |
| `WEB-ERR-005` | reports the error to the backend                                               |
| `WEB-ERR-006` | the skeleton shows its pulse rows                                              |
| `WEB-P2-020`  | SkeletonLine, SkeletonBlock and SkeletonCircle pulse from tokens, aria-hidden  |
| `WEB-P2-021`  | SkeletonRows and SkeletonTiles render that many shapes in an aria-busy wrapper |

## `test/desktop/local.test.ts`

| ID        | Use case                                                                                                      |
| :-------- | :------------------------------------------------------------------------------------------------------------ |
| `DSK-001` | the Linux window has the local library, offline mode and native downloads, but no admin page or app reminder  |
| `DSK-002` | adding a folder indexes its audio files recursively and ignores other files                                   |
| `DSK-003` | tags inside the file win over the file name, and site stamps are cleaned                                      |
| `DSK-004` | the same folder is not added twice                                                                            |
| `DSK-005` | without a path it asks with the folder picker (starting in Music); cancelling adds nothing                    |
| `DSK-006` | a rescan reports added and removed songs and does not re-read unchanged files                                 |
| `DSK-007` | a file that cannot be read is skipped without failing the folder                                              |
| `DSK-008` | a folder that disappeared scans as empty                                                                      |
| `DSK-009` | excluding a folder hides its songs; including it brings them back                                             |
| `DSK-010` | removing a folder forgets its songs and their lyric timing, but leaves the files                              |
| `DSK-011` | the library is kept in Neutralino storage and restored at the next launch                                     |
| `DSK-012` | a corrupt stored library starts empty instead of crashing                                                     |
| `DSK-013` | "open folder" shows the file's folder in the file manager                                                     |
| `DSK-014` | reads a file's bytes with its type; an unknown id is an error                                                 |
| `DSK-015` | the player's real duration is remembered for files the scan could not measure                                 |
| `DSK-016` | server lists swap in this device's copy of a local song and drop ones it lacks                                |
| `DSK-017` | reads a sidecar .lrc next to the file, synced or plain                                                        |
| `DSK-118` | a file of another device is not available here, one of this device is                                         |
| `DSK-018` | the timing fix the user sets applies to the sidecar lyrics                                                    |
| `DSK-019` | a finished download joins the library under "Sonare downloads" and replaces the stream                        |
| `DSK-020` | downloading the same song again keeps one copy; forgetting it unlinks the stream                              |
| `DSK-021` | rescanning downloads drops files deleted outside Sonare                                                       |
| `DSK-022` | downloads indexed by an older version are listed for the download manager to import                           |
| `DSK-023` | downloads go to ~/Music/Sonare until the user picks another folder, which is remembered                       |
| `DSK-024` | cancelling the folder picker keeps the current folder                                                         |
| `DSK-025` | a download is written to a hidden part file, then moved to a free name                                        |
| `DSK-091` | the Windows desktop window reports windows as its client                                                      |
| `DSK-097` | embedded album art is extracted, cached by SHA-256 in app data, and deduplicated across tracks                |
| `DSK-098` | rescanning retains existing cached artwork without re-reading files, and tracks without art keep placeholders |
| `DSK-099` | local track with cached file:// artwork is preserved in MPRIS and resolveArtworkUrl                           |
| `DSK-100` | a local cover shows through a blob URL read once from disk, and a missing one shows nothing                   |
| `DSK-101` | when the connection returns, Offline Mode goes back online with Undo, unless "stay offline" is on             |
| `DSK-102` | an empty device library says so and offers a music folder or going online                                     |

## `test/desktop/offline.test.tsx`

| ID        | Use case                                                                                      |
| :-------- | :-------------------------------------------------------------------------------------------- |
| `DSK-026` | with no internet the app starts in Offline Mode and says why                                  |
| `DSK-027` | with internet it stays online and syncs                                                       |
| `DSK-028` | "stay offline" survives a restart; going online clears it                                     |
| `DSK-112` | going offline scans the music folders again, so deleted and moved songs drop out              |
| `DSK-029` | offline, the queue skips songs that are not on this device                                    |
| `DSK-109` | offline, the queue also plays songs whose whole stream was saved while streaming              |
| `DSK-030` | the confirmation shows what stays available and remembers "stay offline"                      |
| `DSK-031` | settings on the desktop include connection mode and no longer a library & scanning section    |
| `DSK-053` | About in the desktop app checks for a newer build; "What's new" shows its changes in a dialog |
| `DSK-082` | on the latest release About says so, offers its notes and no download                         |
| `DSK-075` | an address saved by an older build's server setting is ignored                                |
| `DSK-032` | with no folders it invites the user to add one, using the folder picker                       |
| `DSK-033` | lists folders; scanning reports what changed; open, exclude and remove work                   |
| `DSK-034` | a failed scan is reported instead of breaking the page                                        |
| `DSK-035` | the downloads folder cannot be removed from the list                                          |
| `DSK-092` | Settings › Connection mode shows the music folders and Add folder in the desktop window       |

## `test/desktop/savedStreams.test.tsx`

| ID        | Use case                                                                                              |
| :-------- | :---------------------------------------------------------------------------------------------------- |
| `DSK-106` | a streamed song is listed while its whole file is in the stream cache, newest first                   |
| `DSK-107` | the list belongs to whoever streamed: another account or a guest sees none, and it survives a restart |
| `DSK-108` | offline with no songs on the device, Home lists the saved songs and plays them as a list              |
| `DSK-111` | offline, Now Playing labels a song saved whole while streaming                                        |

## `test/desktop/player.test.ts`

| ID        | Use case                                                                                  |
| :-------- | :---------------------------------------------------------------------------------------- |
| `DSK-036` | a short file is decoded and played through Web Audio, leaving the element empty           |
| `DSK-037` | pause, play, seek and volume act on the decoded track                                     |
| `DSK-038` | the end of a decoded track tells the queue to move on                                     |
| `DSK-039` | a file too long to decode whole is streamed; a stream failure is reported                 |
| `DSK-117` | Retry after a streamed file fails carries on from the second it had reached               |
| `DSK-040` | a format neither path can read plays through the audio element from a blob url            |
| `DSK-041` | choosing another song stops and releases the previous decoded one                         |
| `DSK-042` | a downloaded song plays from disk, never from the server                                  |
| `DSK-110` | offline, a song saved while streaming plays from its cached file; a vanished file says so |
| `DSK-043` | a blocked start asks the user to press play                                               |
| `DSK-076` | the next song fades in over the last 6 seconds while this one fades out                   |
| `DSK-077` | songs of one album join without a crossfade while gapless is on                           |
| `DSK-093` | crossfade starts at custom crossfadeMs before the end                                     |
| `DSK-094` | fades on play and pause ramp volume and cancel cleanly on rapid toggle                    |
| `DSK-095` | skipping to another song while playing fades out the old one before new starts            |
| `DSK-096` | a seek during the pause fade still pauses, and a skip during the skip fade still loads    |

## `test/screens/home-search.test.tsx`

| ID               | Use case                                                                                     |
| :--------------- | :------------------------------------------------------------------------------------------- |
| `WEB-HOME-001`   | a guest gets trending tiles and cards                                                        |
| `WEB-HOME-002`   | a signed-in user is greeted by name and gets their recent plays as tiles, without duplicates |
| `WEB-HOME-003`   | when the music service is down it explains why and can retry                                 |
| `WEB-HOME-004`   | with a song loaded the header button pauses or resumes it                                    |
| `WEB-HOME-005`   | a trending shelf card plays within the trending list                                         |
| `WEB-HOME-006`   | "See all" shows the full trending shelf                                                      |
| `WEB-HOME-007`   | a signed-in user whose recently played fails to load is told so and can retry                |
| `WEB-HOME-009`   | shows "Haven't played in a while" shelf and plays with the shelf as queue                    |
| `WEB-HOME-010`   | "Haven't played in a while" shelf is hidden when empty, on error, for guests, or offline     |
| `WEB-HOME-011`   | phone layout renders "Haven't played in a while" shelf and plays with the shelf as queue     |
| `WEB-P2-033`     | phone-width Home offline with nothing downloaded points to Downloads                         |
| `WEB-SEARCH-001` | without a query it offers genres from the server, and a genre searches for its query         |
| `WEB-SEARCH-002` | shows a top result and songs, with a result count                                            |
| `WEB-SEARCH-003` | the top result plays within the results                                                      |
| `WEB-SEARCH-004` | the chips search albums, artists and playlists and link to them                              |
| `WEB-P2-028`     | search filter chips expose aria-pressed for the active type                                  |
| `WEB-SEARCH-005` | says when nothing matches                                                                    |
| `WEB-SEARCH-006` | a failed search shows the error and can be retried                                           |
| `WEB-SEARCH-007` | a shared ?q= link fills the search box and is removed from the address                       |
| `WEB-SEARCH-008` | add-songs mode adds a result to the playlist and counts it                                   |
| `WEB-SEARCH-009` | a song that could not be added is un-ticked with a message                                   |
| `WEB-SEARCH-010` | a category without a query searches for its name                                             |
| `WEB-SEARCH-011` | the All tab shows artists from their own search, with a picture and page                     |
| `WEB-SEARCH-012` | pasting a song link fetches the song, renders the row, and plays on click                    |
| `WEB-SEARCH-013` | pasting a playlist link renders the card and links to /playlist/:id                          |
| `WEB-SEARCH-014` | pasting an invalid or missing link shows an error with retry                                 |
| `WEB-SEARCH-015` | pasting a playlist link with owner displays "Playlist · <owner>" and thumbnail               |
| `WEB-SEARCH-016` | while searching it says so instead of "0 results"                                            |
| `WEB-SEARCH-017` | offline, search waits for the connection without stacking messages                           |
| `WEB-SEARCH-018` | a failed search says the music service is down, without the internal host                    |
| `WEB-SEARCH-019` | a top result without a thumbnail shows its own song cover, never an album url with no album  |

## `test/screens/home-offline.test.tsx`

| ID             | Use case                                             |
| :------------- | :--------------------------------------------------- |
| `WEB-HOME-008` | offline, the tiles come from what this device played |

## `test/screens/library-catalog.test.tsx`

| ID                | Use case                                                                                  |
| :---------------- | :---------------------------------------------------------------------------------------- |
| `WEB-LIBRARY-001` | lists the saved songs with a count; Play all plays them in order                          |
| `WEB-LIBRARY-002` | shuffle plays every saved song in some order                                              |
| `WEB-LIBRARY-003` | sorts by title (case-insensitive), then reverses on a second click; sorts by duration     |
| `WEB-LIBRARY-004` | filtering to "On this device" on the web leaves nothing, and says so                      |
| `WEB-LIBRARY-005` | grid view shows the songs as cards that play in the list                                  |
| `WEB-LIBRARY-006` | tabs are reflected in the address, and the address opens a tab                            |
| `WEB-LIBRARY-007` | followed artists link to their pages; empty albums and artists say so                     |
| `WEB-LIBRARY-008` | an old ?view=favourites link opens Songs                                                  |
| `WEB-LIBRARY-009` | a guest's account-only tabs invite them to sign up; Songs works                           |
| `WEB-LIBRARY-010` | genres link to a search for that genre                                                    |
| `WEB-LIBRARY-014` | an empty Songs list shows the empty state, not a chart                                    |
| `WEB-ALBUM-001`   | shows the album, its artist link, year, size and total length                             |
| `WEB-ALBUM-002`   | play and shuffle play the whole album                                                     |
| `WEB-ALBUM-003`   | an unknown album shows "Album not found" with the reason                                  |
| `WEB-ALBUM-038`   | album API failure shows "Could not load album details" and Retry refetches                |
| `WEB-ALBUM-004`   | hearting an album saves it; a failed un-heart puts the heart back and offers Retry        |
| `WEB-ALBUM-007`   | an album already saved in the library starts hearted                                      |
| `WEB-ALBUM-005`   | a guest hearting an album is asked to sign up                                             |
| `WEB-ALBUM-006`   | "More options" opens the menu for all the album's songs                                   |
| `WEB-ARTIST-001`  | shows the album count, the top five songs and the discography, without a listener figure  |
| `WEB-ARTIST-002`  | playing a popular song queues all of the artist's top songs                               |
| `WEB-ARTIST-003`  | follow and unfollow, with the button following the saved state                            |
| `WEB-ARTIST-004`  | a failed follow is undone                                                                 |
| `WEB-ARTIST-005`  | an artist with no songs says so and disables play; an unknown artist is "not found"       |
| `WEB-P2-031`      | an artist with no tracks shows Popular with the shared empty state                        |
| `WEB-ARTIST-039`  | artist API failure shows "Could not load artist profile" and Retry refetches              |
| `WEB-LIBRARY-011` | artists from liked and playlisted songs show their song count; followed ones say so       |
| `WEB-LIBRARY-012` | genres show the browse categories and search for their query                              |
| `WEB-LIBRARY-015` | first page request carries limit, sort, and filter params                                 |
| `WEB-LIBRARY-016` | Load more requests cursor and appends tracks                                              |
| `WEB-LIBRARY-017` | device file merge: local file sorting after last server song is hidden until last page    |
| `WEB-LIBRARY-018` | Play all loads all pages before starting playback and includes device files               |
| `WEB-LIBRARY-019` | offline Most played shows only local and downloaded tracks                                |
| `WEB-LIBRARY-020` | offline Favourites shows only liked device songs                                          |
| `WEB-LIBRARY-021` | grid view renders Load more and allows loading more songs                                 |
| `WEB-LIBRARY-022` | unliking in Liked view hides row without sending refetch request                          |
| `WEB-LIBRARY-023` | selection mode toggle (toolbar button, Esc, Cancel)                                       |
| `WEB-LIBRARY-024` | row click and Shift-click range selection                                                 |
| `WEB-LIBRARY-025` | select-all header checkbox handles all/none/indeterminate                                 |
| `WEB-LIBRARY-026` | batch queue enqueues all selected tracks in order and clears selection                    |
| `WEB-LIBRARY-027` | batch add-to-playlist opens picker with selected tracks and clears selection              |
| `WEB-LIBRARY-028` | batch download enqueues only downloadable server tracks                                   |
| `WEB-LIBRARY-029` | batch remove from liked asks confirmation when >1 liked track selected, deletes in bulk   |
| `WEB-LIBRARY-030` | batch remove from liked removes immediately without dialog when 1 liked track selected    |
| `WEB-LIBRARY-031` | selection resets on tab change and sort change                                            |
| `WEB-LIBRARY-032` | floating action bar renders icon-only buttons with aria-labels and tooltips in narrow     |
| `WEB-LIBRARY-033` | phone and tablet show each of the five Library tabs in order; Downloads renders downloads |
| `WEB-LIBRARY-034` | pinned views render without tabs and with phone back button navigating back or playlists  |
| `WEB-LIBRARY-035` | Most played view displays plays count in track subtitle below 720px                       |
| `WEB-LIBRARY-036` | albums tab failure shows "Couldn't load your library" with Retry that refetches           |
| `WEB-LIBRARY-037` | artists tab failure shows "Couldn't load your library" with Retry that refetches          |
| `WEB-LIBRARY-038` | a bulk unlike that saves offers Undo, which likes the songs again                         |
| `WEB-LIBRARY-039` | a bulk unlike that fails shows an error with Retry, which sends it again                  |

## `test/screens/player-screens.test.tsx`

| ID               | Use case                                                                               |
| :--------------- | :------------------------------------------------------------------------------------- |
| `WEB-NP-001`     | with nothing playing it points back to Home                                            |
| `WEB-NP-002`     | shows the song, its album, artist link, stream quality and time left                   |
| `WEB-NP-003`     | lists the next songs up to the limit, and clicking one plays it                        |
| `WEB-P2-011`     | an up-next row is a button that plays its song from the keyboard                       |
| `WEB-NP-004`     | transport, shuffle, repeat and seek go to the player                                   |
| `WEB-NP-005`     | a playback error is shown with a retry                                                 |
| `WEB-NP-006`     | leaving goes home on a direct visit                                                    |
| `WEB-LYRICS-001` | highlights the line at the current position, without naming the catalog source         |
| `WEB-P2-015`     | auto-scroll jumps instantly under prefers-reduced-motion, and glides otherwise         |
| `WEB-P2-016`     | on the web build the lyrics text is selectable                                         |
| `WEB-LYRICS-002` | clicking a line seeks there                                                            |
| `WEB-LYRICS-003` | a signed-in user nudges the timing: it moves at once and is saved once, after the taps |
| `WEB-LYRICS-004` | a guest fixing the timing is asked to create an account                                |
| `WEB-LYRICS-005` | lyrics are read-only: no editing, adding or importing                                  |
| `WEB-LYRICS-006` | a timing change still waiting is saved when the screen closes                          |
| `WEB-LYRICS-007` | the auto-scroll switch is there for synced lyrics only                                 |
| `WEB-LYRICS-008` | plain-text view drops timestamps; auto-scroll can be switched off and is remembered    |
| `WEB-LYRICS-009` | unsynced lyrics show as plain text with no timing controls                             |
| `WEB-LYRICS-010` | with nothing playing it says so                                                        |
| `WEB-QROUTE-001` | /queue opens the queue panel and returns to Home                                       |
| `WEB-EQ-001`     | picking a preset moves the faders to its curve                                         |
| `WEB-EQ-002`     | moving a fader makes a custom curve, and double-click resets it to 0 dB                |
| `WEB-EQ-003`     | turning the equalizer off disables presets and faders                                  |
| `WEB-EQ-004`     | bass boost, virtualizer and speed apply and show their values                          |
| `WEB-EQ-005`     | gapless and normalization switches update the account settings                         |
| `WEB-EQ-006`     | the crossfade switch turns crossfade on; gapless then says it skips one album          |
| `WEB-EQ-007`     | toggling spatial audio enables presets and soundstage controls                         |
| `WEB-EQ-008`     | selecting spatial presets switches active acoustic profile                             |
| `WEB-EQ-009`     | switching to custom soundstage mode displays the 2D disc and controls                  |
| `WEB-EQ-010`     | dragging soundstage marker or using arrow keys updates custom coordinates              |
| `WEB-EQ-011`     | spatial controls sliders adjust distance, width, intensity, and ambience               |
| `WEB-EQ-012`     | compare bypass button toggles temporary bypass without altering settings               |
| `WEB-EQ-013`     | the soundstage marker lands under the pointer: the disc edge is the farthest distance  |
| `WEB-EQ-014`     | leaving the Audio screen ends Compare, and Reset position keeps the sliders            |
| `WEB-EQ-015`     | without Web Audio the section says so and spatial audio cannot be switched on          |
| `WEB-EQ-016`     | in offline mode the spatial preset cards use the gold accent                           |
| `WEB-EQ-017`     | crossfade length slider and fade-on-play-pause switch control dsp state                |
| `WEB-EQ-018`     | the background music presets have their own group and can be picked                    |
| `WEB-NP-007`     | "Add to playlist" opens the playlist picker for the song                               |
| `WEB-NP-008`     | a guest is asked to sign up first, and gets the picker once signed in                  |
| `WEB-NP-010`     | the transport is one unwrapped row with Play in the middle; song actions get their own |
| `WEB-LYRICS-011` | asks for lyrics in the preferred script, and asks again when it changes                |
| `WEB-LYRICS-012` | a song whose lyrics can't be found gets a disabled Lyrics button with a tooltip        |
| `WEB-LYRICS-013` | a guest who signs in to fix the timing gets that change saved                          |
| `WEB-LYRICS-014` | LRCLIB down says so and retries, instead of "No lyrics"                                |

## `test/screens/playing-from.test.tsx`

| ID                 | Use case                                                                                                      |
| :----------------- | :------------------------------------------------------------------------------------------------------------ |
| `WEB-PLAYFROM-001` | Now Playing shows a "Playing from" name started in Hindi in English, and follows a switch back                |
| `WEB-PLAYFROM-002` | user names show as saved; a key fills its placeholders; an unknown key falls back to the name                 |
| `WEB-PLAYFROM-003` | the same list started again in another language is the same "Playing from" (no Undo); other arguments are not |
| `WEB-PLAYFROM-004` | a saved key and its arguments come back; a damaged one is dropped and the name kept                           |

## `test/screens/playlists.test.tsx`

| ID                  | Use case                                                                                               |
| :------------------ | :----------------------------------------------------------------------------------------------------- |
| `WEB-PLAYLISTS-001` | a guest sees Liked Songs, an invitation, and is asked to sign up to create one                         |
| `WEB-PLAYLISTS-002` | lists the user's playlists with size and where they live                                               |
| `WEB-PLAYLISTS-003` | creating a playlist opens it; a failure stays in the dialog with the name kept                         |
| `WEB-PLAYLISTS-004` | in Offline Mode the stored own playlists are shown with device counts; no server call                  |
| `WEB-PLAYLISTS-005` | Playlists screen pins Liked Songs first and Most played second (online user only)                      |
| `WEB-PLAYLISTS-006` | until the lists arrive the header says loading, not a count of the pinned cards                        |
| `WEB-PLAYLISTS-040` | playlist list API fails: shows error with Retry that refetches both lists                              |
| `WEB-PLAYLISTS-042` | saved playlists failing alone keeps your playlists and shows a strip with Retry                        |
| `WEB-P2-035`        | pinned, own and saved cards share the PlaylistCard shell                                               |
| `WEB-PLAYLIST-001`  | the user's own playlist shows "Made by you", its length, and an Add songs link                         |
| `WEB-PLAYLIST-002`  | a public playlist cannot be edited                                                                     |
| `WEB-PLAYLIST-003`  | play and shuffle play the playlist                                                                     |
| `WEB-PLAYLIST-004`  | removing a song takes it out at once and tells the server its position                                 |
| `WEB-PLAYLIST-005`  | a failed removal puts the song back and says so                                                        |
| `WEB-PLAYLIST-006`  | dragging reorders at once and saves the move; a failed save restores the order                         |
| `WEB-PLAYLIST-007`  | an empty playlist says so, cannot play, but can still be deleted from its menu                         |
| `WEB-PLAYLIST-008`  | someone else's own-playlist link shows "Playlist not found" to a guest                                 |
| `WEB-PLAYLIST-041`  | playlist detail API fails: shows error with Retry that refetches                                       |
| `WEB-PLAYLIST-009`  | an own playlist is renamed from its menu; the page shows the new name, a failure stays in the dialog   |
| `WEB-PLAYLIST-010`  | a YouTube playlist is saved to the library like an album; a guest is asked to sign in                  |
| `WEB-PLAYLIST-011`  | saved YouTube playlists appear in Saved from YouTube section on Playlists screen                       |
| `WEB-PLAYLIST-012`  | PlaylistDetail reads saved state from saved playlists, unsaves via DELETE, and fires playlists-changed |
| `WEB-PLAYLIST-013`  | while its songs load, a playlist shows visible placeholders and its own song count                     |

## `test/screens/offline-playlists.test.tsx`

| ID             | Use case                                                                                             |
| :------------- | :--------------------------------------------------------------------------------------------------- |
| `WEB-OFPL-001` | saveOfflinePlaylists persists the list for the signed-in user and is readable by getOfflinePlaylists |
| `WEB-OFPL-002` | saveOfflinePlaylistSongs saves songs per playlist id and tracks updatedAt                            |
| `WEB-OFPL-003` | signing in as a different user shows nothing until that user has data                                |
| `WEB-OFPL-004` | signing out clears the view (another user or guest sees nothing)                                     |
| `WEB-OFPL-005` | saveOfflinePlaylists drops songs for playlists no longer in the list                                 |
| `WEB-OFPL-006` | offline Playlists lists only sonare: playlists from the offline store                                |
| `WEB-OFPL-007` | offline Playlists dims playlists with no songs on this device                                        |
| `WEB-OFPL-008` | offline Playlists does not show the New playlist button                                              |
| `WEB-OFPL-009` | offline own playlist shows meta from the offline store and no Add songs button                       |
| `WEB-OFPL-010` | offline own playlist shows empty-state message when songs aren't on device                           |
| `WEB-OFPL-011` | offline Playlists counts the songs on this device and does not dim a playlist that has some          |
| `WEB-OFPL-012` | offline own playlist lists only the songs on this device and says how many need the internet         |

## `test/screens/virtual-rows.test.tsx`

| ID             | Use case                                                                                             |
| :------------- | :--------------------------------------------------------------------------------------------------- |
| `WEB-VIRT-001` | with a measured container (clientHeight > 0) only a visible window of rows is returned               |
| `WEB-VIRT-002` | without a measured container (clientHeight = 0) every row is returned (null-state fallback)          |
| `WEB-VIRT-003` | scrolling the element fires a scroll event and shifts the rendered window                            |
| `WEB-VIRT-004` | the Library screen draws a slice of rows in a box as tall as every row when virtualisation is active |
| `WEB-VIRT-005` | without layout (clientHeight = 0) all rows are rendered and no large spacer appears                  |
| `WEB-VIRT-006` | scrolling moves the drawn rows inside the box but never changes its height                           |
| `WEB-VIRT-007` | the height of a drawn row replaces the guessed one                                                   |

## `test/screens/load-more.test.tsx`

| ID             | Use case                                                  |
| :------------- | :-------------------------------------------------------- |
| `WEB-PAGE-001` | Load more asks for the next page and appends it           |
| `WEB-PAGE-002` | no cursor from the server means no Load more              |
| `WEB-PAGE-003` | a failed next page keeps the list and offers a retry      |
| `WEB-PAGE-004` | a new query replaces the pages instead of adding to them  |
| `WEB-PAGE-005` | an album appends its next page of songs                   |
| `WEB-PAGE-006` | a YouTube playlist appends its next page of songs         |
| `WEB-PAGE-007` | an own playlist comes whole, so it never offers Load more |

## `test/screens/recent-searches.test.tsx`

| ID                     | Use case                                                                            |
| :--------------------- | :---------------------------------------------------------------------------------- |
| `WEB-RECENTSEARCH-001` | a query whose result was used is offered again, and picking it searches for it      |
| `WEB-RECENTSEARCH-002` | pressing Enter remembers the typed query at once                                    |
| `WEB-RECENTSEARCH-003` | picking a suggestion remembers the completed query                                  |
| `WEB-RECENTSEARCH-004` | keeps the newest first, only ten, and moves a repeat to the front whatever its case |
| `WEB-RECENTSEARCH-005` | the × forgets just that query                                                       |
| `WEB-RECENTSEARCH-006` | Clear forgets them all                                                              |
| `WEB-RECENTSEARCH-007` | the list survives a restart                                                         |
| `WEB-RECENTSEARCH-008` | unreadable or junk saved searches are ignored                                       |

## `test/screens/settings-downloads.test.tsx`

| ID                 | Use case                                                                                              |
| :----------------- | :---------------------------------------------------------------------------------------------------- |
| `WEB-SETTINGS-001` | a guest is offered to create an account or sign in                                                    |
| `WEB-SETTINGS-002` | a signed-in user sees their profile and can sign out                                                  |
| `WEB-SETTINGS-003` | the web build shows no desktop-only sections, on either layout                                        |
| `WEB-SETTINGS-004` | playback: streaming quality and the two switches change the settings                                  |
| `WEB-SETTINGS-005` | choosing a section updates the address and shows it                                                   |
| `WEB-SETTINGS-006` | download quality choices follow the file format                                                       |
| `WEB-SETTINGS-007` | shows download progress counts and links to the Downloads page                                        |
| `WEB-SETTINGS-008` | choosing a download folder confirms it; cancelling says nothing; a failure is reported                |
| `WEB-SETTINGS-009` | a picked folder shows its name and can be reset to the default                                        |
| `WEB-SETTINGS-010` | an unverified user verifies with the emailed code or sends a new one; verified users see no prompt    |
| `WEB-DLPAGE-001`   | with nothing downloaded it says so and where files go                                                 |
| `WEB-DLPAGE-002`   | in-progress rows show their state, size and progress, with the right control                          |
| `WEB-DLPAGE-003`   | finished downloads are counted, and play as a queue of downloads                                      |
| `WEB-DLPAGE-004`   | "Save again" re-saves the kept copy, and explains when there is none                                  |
| `WEB-DLPAGE-005`   | deleting asks first, warns that the browser keeps its file, and reports the result                    |
| `WEB-DLPAGE-006`   | cancelling an unfinished download needs no file warning                                               |
| `WEB-DLPAGE-007`   | "Delete all" removes every finished download                                                          |
| `WEB-SETTINGS-011` | audio: the lyrics language is chosen per device; there is no output row                               |
| `WEB-SETTINGS-012` | the web build lists no app downloads (the intro page has them); "What's new" shows the latest release |
| `WEB-SETTINGS-013` | at phone width a row of chips jumps to each shown section, in page order                              |
| `WEB-SETTINGS-014` | tapping a chip smooth-scrolls its section to the top and highlights it                                |
| `WEB-SETTINGS-015` | ?section= opens the phone layout at that section with its chip highlighted                            |
| `WEB-SETTINGS-016` | scrolling moves the highlight to the last section that reached the chip row                           |
| `WEB-SETTINGS-017` | opened with ?section=, scrolling past it moves the highlight and never pulls the page back            |
| `WEB-SETTINGS-018` | scrolled to the very bottom, the last section is highlighted                                          |
| `WEB-SETTINGS-019` | a tapped chip stays highlighted while the jump scrolls, until the user scrolls                        |
| `WEB-SETTINGS-020` | language section exists and picking a language updates settings                                       |
| `WEB-SETTINGS-021` | the web build has no Downloads chip or section                                                        |
| `WEB-SETTINGS-022` | Send error reports is on until the user turns it off, and the choice is kept                          |

## `test/screens/signin.test.tsx`

| ID               | Use case                                                                                |
| :--------------- | :-------------------------------------------------------------------------------------- |
| `WEB-SIGNIN-001` | signs in with trimmed email, welcomes the user and goes home                            |
| `WEB-SIGNIN-002` | shows the server error and stays on the form                                            |
| `WEB-SIGNIN-003` | cannot submit until both email and password are filled                                  |
| `WEB-SIGNIN-004` | shows "Please wait…" while the request is out                                           |
| `WEB-SIGNIN-005` | switching modes adds the display name field and clears the error                        |
| `WEB-SIGNIN-006` | registers with the given name, or the email name when left blank                        |
| `WEB-SIGNIN-007` | shows why the account is needed and finishes the guest's action after signing up        |
| `WEB-SIGNIN-008` | leaving without signing in forgets the guest's action                                   |
| `WEB-SIGNIN-009` | "Forgot password?" emails a code, checks it, sets the new password and fills in sign-in |
| `WEB-SIGNIN-010` | a wrong code or a rate limit shows why, and "Back to sign in" returns to the form       |
| `WEB-SIGNIN-011` | after signing up, the emailed code can be entered before going on, or skipped           |
| `WEB-SIGNIN-012` | "Skip for now" goes on unverified                                                       |
| `WEB-SIGNIN-013` | each field has a label above it that stays while typing                                 |

## `test/screens/landing.test.tsx`

| ID             | Test                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `WEB-LAND-001` | links every build to the latest GitHub release under its fixed name                     |
| `WEB-LAND-002` | opens the web app at /home                                                              |
| `WEB-LAND-003` | a Linux visitor gets the AppImage first, with the Linux card leading the downloads      |
| `WEB-LAND-004` | an Android phone gets the APK, not the Linux build its user agent also mentions         |
| `WEB-LAND-005` | macOS and other systems start in the browser                                            |
| `WEB-LAND-006` | shows the version and size from /releases next to the download                          |
| `WEB-LAND-007` | the buttons still work when /releases fails                                             |
| `WEB-LAND-008` | sets the page title while it is open and puts the old one back                          |
| `WEB-LAND-009` | switches the screenshots between Android and Linux                                      |
| `WEB-LAND-010` | detectOs reads the platform, Android before Linux, ChromeOS as other                    |
| `WEB-LAND-011` | releaseLabel matches platform and format, and skips missing builds                      |
| `WEB-LAND-012` | the footer links to contact, bug reports, the privacy page, GitHub and the credits      |
| `WEB-LAND-013` | the privacy page says what is stored, how to delete it, and whom to ask                 |
| `WEB-LAND-014` | renders the landing without importing the app root                                      |
| `WEB-LAND-015` | the hero has no opacity-0 initial style                                                 |
| `WEB-LAND-016` | screenshot frames carry srcSet and sizes with high fetchPriority on the hero            |
| `WEB-LAND-017` | the reveal hook adds the visible class on intersect                                     |
| `WEB-LAND-018` | the reveal hook keeps content visible without IntersectionObserver                      |
| `WEB-LAND-019` | the reveal hook reveals immediately under prefers-reduced-motion                        |
| `WEB-LAND-020` | SiteRoot switches between Landing and Privacy based on pathname                         |
| `WEB-LAND-021` | the web build does not import or initialise Neutralino on the site root                 |
| `WEB-LAND-022` | when GitHub refuses (its hourly limit per address), the backend's list gives the links  |
| `WEB-LAND-023` | reads GitHub's release: versioned and pre-1.6 names and the setup, other files left out |
| `WEB-LAND-024` | answers every FAQ on the page and links to it from the header                           |
| `WEB-LAND-025` | the build writes the landing markup and search tags into index.html                     |
| `WEB-LAND-026` | the structured data and llms.txt carry the app, its price and the FAQ                   |
| `WEB-LAND-027` | Windows gets the setup once the release carries one, with the portable .exe beside it   |
| `WEB-LAND-028` | the build writes the privacy page with its own title and canonical url                  |
| `WEB-LAND-029` | robots.txt lets crawlers read /home, whose noindex header keeps it out of search        |

## `test/screens/email-links.test.tsx`

| ID              | Use case                                                                              |
| :-------------- | :------------------------------------------------------------------------------------ |
| `WEB-EMAIL-001` | the reset link sets the new password with its token and signs this device out         |
| `WEB-EMAIL-002` | mismatched new passwords are refused without calling the server                       |
| `WEB-EMAIL-003` | an expired reset link shows the server error                                          |
| `WEB-EMAIL-004` | a reset link without a token says so and shows no form                                |
| `WEB-EMAIL-005` | the verify link is sent once (even under StrictMode) and refreshes the signed-in user |
| `WEB-EMAIL-006` | a used or expired verify link shows the server error                                  |
| `WEB-EMAIL-007` | a verify link without a token fails without calling the server                        |

## `test/unit/scrollRestoration.test.tsx`

| ID           | Use case                                                                     |
| :----------- | :--------------------------------------------------------------------------- |
| `WEB-P2-022` | back restores the saved scroll position; a new entry starts at the top       |
| `WEB-P2-050` | a container remounted per route restores on the new element, not the old one |
| `WEB-P2-051` | a new entry on the same page starts at the top without remounting            |
| `WEB-P2-052` | scrolling while a restore is still retrying stops the restore                |

## `test/unit/api.test.ts`

| ID            | Use case                                                                         |
| :------------ | :------------------------------------------------------------------------------- |
| `WEB-API-001` | tags every request with X-Sonare-Client and sends no token as a guest            |
| `WEB-API-002` | sends the access token as a Bearer header once signed in                         |
| `WEB-API-003` | drops empty, null and undefined params but keeps 0 and false                     |
| `WEB-API-004` | URL-encodes ids that contain reserved characters                                 |
| `WEB-API-005` | sends JSON bodies with a JSON content type                                       |
| `WEB-API-006` | uses PUT to save and DELETE to remove favourites and follows                     |
| `WEB-API-007` | removes and reorders playlist tracks with the documented verbs and bodies        |
| `WEB-API-008` | passes stream quality and format through to /tracks/:id/stream                   |
| `WEB-API-009` | builds artwork URLs on the API origin, with an optional size                     |
| `WEB-API-010` | turns an error body into an ApiError with status, code and message               |
| `WEB-API-011` | falls back to a status message when the error body has no message                |
| `WEB-API-012` | reports "HTTP error <status>" when an error response is not JSON                 |
| `WEB-API-013` | resolves to an empty object for 204 and for a successful non-JSON body           |
| `WEB-API-014` | rejects with a TypeError when the server cannot be reached                       |
| `WEB-API-015` | refreshes on 401 and retries the request once with the new token                 |
| `WEB-API-016` | signs the user out and surfaces the 401 when the refresh is refused              |
| `WEB-API-017` | shares one refresh between requests that fail at the same time                   |
| `WEB-API-018` | does not try to refresh a guest request that gets 401                            |
| `WEB-API-019` | explains upstream outages, unreachable servers and other failures in plain words |
| `WEB-API-020` | saving an album or following an artist sends what the app knows about it         |
| `WEB-API-021` | queries not-played-lately with limit parameter                                   |
| `WEB-API-022` | queries /me/saved-playlists to fetch saved YouTube playlists                     |
| `WEB-API-023` | clearHistory sends DELETE to /me/history                                         |

## `test/unit/audioDemux.test.ts`

| ID              | Use case                                                                                            |
| :-------------- | :-------------------------------------------------------------------------------------------------- |
| `WEB-DEMUX-001` | splits frames after the ID3 tag, with exact start times and duration                                |
| `WEB-DEMUX-002` | skips junk before the first frame, including a false sync word, and stops at an ID3v1 tag           |
| `WEB-DEMUX-003` | recognises mono files                                                                               |
| `WEB-DEMUX-004` | a file with no MP3 frames is left to the audio element                                              |
| `WEB-DEMUX-005` | reads the OpusHead and times each packet from its TOC byte                                          |
| `WEB-DEMUX-006` | joins a packet that continues onto the next page                                                    |
| `WEB-DEMUX-007` | ignores pages from another logical stream                                                           |
| `WEB-DEMUX-008` | Ogg Vorbis and broken pages are not demuxed                                                         |
| `WEB-DEMUX-009` | finds the Opus track and its blocks, even inside an unknown-size segment                            |
| `WEB-DEMUX-010` | laced blocks and non-Opus tracks are left to the audio element                                      |
| `WEB-DEMUX-011` | packetAt finds the packet playing at a time                                                         |
| `WEB-DEMUX-012` | formats it does not handle return null                                                              |
| `WEB-DEMUX-013` | a file still downloading gives only whole packets, more as it grows, and the length from its header |
| `WEB-DEMUX-014` | a seek index maps times to clusters, and a stretch from one of them demuxes on its own              |

## `test/unit/auth.test.ts`

| ID             | Use case                                                                                          |
| :------------- | :------------------------------------------------------------------------------------------------ |
| `WEB-AUTH-001` | signing in stores the session, tells listeners and clears the signed-out flag                     |
| `WEB-AUTH-002` | a rejected sign-in throws the server message and leaves the user signed out                       |
| `WEB-AUTH-003` | a sign-in failure without a message reports the status                                            |
| `WEB-AUTH-004` | signing up sends the display name and starts a session                                            |
| `WEB-AUTH-005` | signing up with a taken email throws the conflict message                                         |
| `WEB-AUTH-006` | signing out revokes the refresh token on the server and forgets the session                       |
| `WEB-AUTH-007` | signing out still clears the session when the server is unreachable                               |
| `WEB-AUTH-008` | a guest signing out makes no request                                                              |
| `WEB-AUTH-009` | an unsubscribed listener is not told about later changes                                          |
| `WEB-AUTH-010` | restores a saved session on start-up                                                              |
| `WEB-AUTH-011` | ignores a corrupt saved user instead of crashing                                                  |
| `WEB-AUTH-012` | refreshing without a refresh token signs out and returns null                                     |
| `WEB-AUTH-013` | a refresh that fails for any reason but a refused token keeps the session                         |
| `WEB-AUTH-014` | without dev credentials, auth is ready immediately                                                |
| `WEB-AUTH-015` | holds auth-ready until the dev account has signed in                                              |
| `WEB-AUTH-016` | registers the dev account when it does not exist yet                                              |
| `WEB-AUTH-017` | retries sign-in once when registration races an existing account                                  |
| `WEB-AUTH-018` | settles as a guest when every dev login attempt fails                                             |
| `WEB-AUTH-019` | does not sign straight back in after the user signed out                                          |
| `WEB-AUTH-020` | asks a guest in place, then sends them to sign-up with the reason and holds the action until then |
| `WEB-AUTH-021` | runs the action straight away for a signed-in user                                                |
| `WEB-AUTH-022` | keeps only the latest pending action, and cancelling drops it                                     |
| `WEB-AUTH-023` | a refused refresh token signs out                                                                 |
| `WEB-AUTH-024` | tokens another tab renewed are used instead of spending the old refresh token                     |
| `WEB-AUTH-025` | losing the refresh race to another tab keeps the session the other tab saved                      |
| `WEB-AUTH-026` | signing out or in another tab applies here                                                        |
| `WEB-AUTH-027` | signing up sends the picked language (none picked: WEB-AUTH-004)                                  |

## `test/unit/downloadTargets.test.ts`

| ID            | Use case                                                                        |
| :------------ | :------------------------------------------------------------------------------ |
| `WEB-TGT-001` | on the web, downloads go to the browser's Downloads by default                  |
| `WEB-TGT-002` | browsers without a folder picker are never asked                                |
| `WEB-TGT-003` | Chromium asks once for a folder and uses the one picked                         |
| `WEB-TGT-004` | cancelling the picker settles on browser downloads and does not ask again       |
| `WEB-TGT-005` | resetting goes back to browser downloads                                        |
| `WEB-TGT-006` | keeps partial data across reopening, so a download can resume                   |
| `WEB-TGT-007` | finishing hands the file to the browser under its name and keeps a copy         |
| `WEB-TGT-008` | deleting explains that the browser owns the saved file, and drops the kept copy |
| `WEB-TGT-009` | discarding a part empties it                                                    |
| `WEB-TGT-010` | writes a hidden part file in the folder and resumes from its size               |
| `WEB-TGT-011` | finishing never overwrites: it picks "Name (2)" when the name is taken          |
| `WEB-TGT-012` | on browsers without move(), finishing copies the part and removes it            |
| `WEB-TGT-013` | after a reload the folder needs permission again; a click can re-grant it       |
| `WEB-TGT-014` | deleting a file that was already removed reports it as missing                  |
| `WEB-TGT-015` | concat joins chunks in order                                                    |

## `test/unit/downloads.test.ts`

| ID           | Use case                                                                                             |
| :----------- | :--------------------------------------------------------------------------------------------------- |
| `WEB-DL-001` | queues server songs once, skips local files, and remembers the list                                  |
| `WEB-DL-002` | uses the quality and format from settings                                                            |
| `WEB-DL-003` | fetches the file in 2 MB ranges; bytes that are not WebM Opus are saved as they are, as "Title.webm" |
| `WEB-DL-004` | names AAC downloads .m4a and strips characters file systems reject                                   |
| `WEB-DL-005` | with no size from the server, a short final range ends the download                                  |
| `WEB-DL-006` | runs at most two downloads at a time and starts the next when one finishes                           |
| `WEB-DL-007` | tells the user once the whole batch is saved                                                         |
| `WEB-DL-008` | refuses a video-only stream with a clear reason                                                      |
| `WEB-DL-009` | fails with a permission message when the folder cannot be written                                    |
| `WEB-DL-010` | an expired stream url (403) is re-resolved and the same file continues                               |
| `WEB-DL-011` | gives up after the server keeps refusing fresh urls                                                  |
| `WEB-DL-012` | pausing keeps the bytes so far, and resuming asks only for the rest                                  |
| `WEB-DL-013` | starts over when the server now serves a different file than the part holds                          |
| `WEB-DL-014` | a server that ignores Range on resume does not duplicate bytes                                       |
| `WEB-DL-015` | a part that already holds the whole file (416) is finished without re-downloading                    |
| `WEB-DL-016` | a dropped connection is retried after a pause and the download completes                             |
| `WEB-DL-017` | downloads interrupted by closing the app carry on at the next start                                  |
| `WEB-DL-018` | asking again for a failed download retries it instead of adding a duplicate                          |
| `WEB-DL-019` | deleting a finished download removes its file and the list entry                                     |
| `WEB-DL-020` | a file that has moved is only removed from the list, with the reason                                 |
| `WEB-DL-021` | removing an unfinished download throws away its partial data                                         |
| `WEB-DL-022` | removeMany counts files that could not be deleted                                                    |
| `WEB-DL-023` | "save again" hands the kept copy to the browser, and reports when there is none                      |
| `WEB-DL-024` | pause all and resume all act on every unfinished download                                            |
| `WEB-DL-025` | a download becomes a playable track with its metadata                                                |
| `WEB-DL-026` | newly queued downloads wait for short AI titles when available, using short names in items and files |
| `WEB-DL-027` | download enqueue falls back to original titles without waiting when AI is off, offline, or failing   |
| `WEB-DL-028` | a finished WebM Opus download is saved as a tagged .opus with its cover                              |
| `WEB-DL-029` | tags finished AAC download with metadata and cover in .m4a                                           |

## `test/unit/oggOpus.test.ts`

| ID            | Use case                                                                              |
| :------------ | :------------------------------------------------------------------------------------ |
| `WEB-OGG-001` | Ogg's CRC32 gives the reference check value                                           |
| `WEB-OGG-002` | the FLAC picture block is a big-endian front cover with type, size and data           |
| `WEB-OGG-003` | OpusTags holds the vendor and only the comments that are present                      |
| `WEB-OGG-004` | a header packet spans pages with correct lacing, including lengths that divide by 255 |
| `WEB-OGG-005` | the audio packets come out unchanged, on valid pages with growing granules            |
| `WEB-OGG-006` | the tags survive a comment header that spans pages                                    |
| `WEB-OGG-007` | anything that is not Opus in WebM gives null, so the file is kept as downloaded       |

## `test/unit/mp4Cover.test.ts`

| ID            | Use case                                                                                 |
| :------------ | :--------------------------------------------------------------------------------------- |
| `WEB-MP4-001` | injects metadata and cover art into MP4 moov atom                                        |
| `WEB-MP4-002` | replaces existing udta/meta tags cleanly                                                 |
| `WEB-MP4-003` | adjusts stco offsets when moov precedes mdat                                             |
| `WEB-MP4-004` | returns null when moov atom is absent                                                    |
| `WEB-MP4-005` | a fragmented file: an explicit base-data-offset and mfra moof offsets move with the data |
| `WEB-MP4-006` | a PNG cover is written as covr data type 14, a JPEG as 13                                |

## `test/unit/coverArt.test.ts`

| ID              | Use case                                                      |
| :-------------- | :------------------------------------------------------------ |
| `WEB-COVER-001` | reads a JPEG size from its start-of-frame, past other markers |
| `WEB-COVER-002` | reads a PNG size from IHDR and gives null for other images    |

## `test/unit/dsp.test.ts`

| ID            | Use case                                                                                           |
| :------------ | :------------------------------------------------------------------------------------------------- |
| `WEB-DSP-001` | starts on the Sonare preset, and restores a saved curve                                            |
| `WEB-DSP-002` | a saved curve with the wrong number of bands, or unreadable, falls back to the default             |
| `WEB-DSP-003` | moving a band clamps it to ±12 dB, switches to Custom and is remembered                            |
| `WEB-DSP-004` | choosing a preset loads its curve and saves the preset to the account                              |
| `WEB-DSP-005` | an unknown preset name changes nothing                                                             |
| `WEB-DSP-006` | releasing a fader commits the current preset name                                                  |
| `WEB-DSP-007` | adopts the account's preset after sign-in, unless the user has a custom curve                      |
| `WEB-DSP-008` | useDsp re-renders on changes                                                                       |
| `WEB-DSP-009` | playback speed reaches the element and keeps the pitch                                             |
| `WEB-DSP-010` | builds 8 EQ bands (low shelf, peaks, high shelf) and applies the curve                             |
| `WEB-DSP-011` | turning the EQ off flattens every stage without tearing the graph down                             |
| `WEB-DSP-012` | the virtualizer widens stereo: full width is 2.5x, zero is untouched                               |
| `WEB-DSP-013` | loudness normalization is a gentle compressor; off is a pass-through                               |
| `WEB-DSP-014` | without Web Audio, playback carries on unprocessed                                                 |
| `WEB-DSP-015` | a suspended context is resumed on the next play                                                    |
| `WEB-DSP-016` | the waveform level meter hears every source before the EQ                                          |
| `WEB-DSP-017` | the output ends in a hard limiter at -1 dB, normalization on or off                                |
| `WEB-DSP-018` | spatial stage is inserted between the virtualizer merge and the normalization compressor           |
| `WEB-DSP-019` | spatial stage crossfades dry to wet when enabled, and fades back to dry when bypassed or disabled  |
| `WEB-DSP-020` | spatial stage applies distance, air LPF, rear shelf, and trim gain when parameters change          |
| `WEB-DSP-021` | spatial stage smooths azimuth and spread transitions across animation frames                       |
| `WEB-DSP-022` | spatial stage convolver switches impulse response buffers on room change and reuses cached buffers |
| `WEB-DSP-023` | renderer fallback selects head-model path when HRTF is unavailable or probe returns headModel      |
| `WEB-DSP-024` | probeSpatialRenderer detects HRTF or falls back safely to head-model                               |
| `WEB-DSP-025` | spatial audio off is transparent: the dry path takes the input as is, nothing feeds the wet path   |
| `WEB-DSP-026` | switching spatial audio on again after its wet path went idle feeds the whole wet chain again      |
| `WEB-DSP-027` | only the selected renderer is fed; the head model shadows and quietens each speaker's far ear      |
| `WEB-DSP-028` | the renderer probe accepts a real HRTF response and rejects equal-power or silent ones             |
| `WEB-DSP-029` | without Web Audio, spatial audio reports that it is unsupported                                    |
| `WEB-DSP-030` | the renderer probe keeps its source playing well past the impulse, so WebKitGTK renders it         |
| `WEB-DSP-031` | clamps crossfadeMs to 1000..12000 in steps of 500 on load and set                                  |
| `WEB-DSP-032` | a background music preset makes the tone filter a low shelf, and stage presets set it back         |

## `test/unit/spatial.test.ts`

| ID                | Use case                                                                                 |
| :---------------- | :--------------------------------------------------------------------------------------- |
| `WEB-SPATIAL-001` | defaults are disabled and use concert preset                                             |
| `WEB-SPATIAL-002` | sanitizeSpatial rejects junk and clamps (x, y) into the unit disc                        |
| `WEB-SPATIAL-003` | polar round-trip maps angles correctly, including behind (0, -1)                         |
| `WEB-SPATIAL-004` | shortestArc from 350° to 10° passes through 0° with +20° difference                      |
| `WEB-SPATIAL-005` | directionLabel and distanceLabel format human readouts                                   |
| `WEB-SPATIAL-006` | presets resolve to distinct acoustic parameters                                          |
| `WEB-SPATIAL-007` | reverb-to-direct ratio rises with distance                                               |
| `WEB-SPATIAL-008` | the wet path is level-matched to the original: pre-gain + trim cancel its power ±1.5 dB  |
| `WEB-SPATIAL-009` | rear shelf is capped at -2 dB under HRTF renderer                                        |
| `WEB-SPATIAL-010` | bypass makes spatial stage inactive without clearing settings                            |
| `WEB-SPATIAL-016` | desktop spatial store manages settings, continuous custom updates, bypass, and support   |
| `WEB-SPATIAL-017` | a disc point maps to a position (edge = farthest, up = front); drawn stage matches audio |
| `WEB-SPATIAL-018` | background music presets are kept when saved; unknown presets fall back to concert       |
| `WEB-SPATIAL-019` | background music: My Room closest, Café furthest and widest, room louder than direct     |
| `WEB-SPATIAL-020` | background music plays quieter than the original by its level drop                       |

## `test/unit/spatialReverb.test.ts`

| ID                | Use case                                                |
| :---------------- | :------------------------------------------------------ |
| `WEB-SPATIAL-011` | renderImpulse produces deterministic output across runs |
| `WEB-SPATIAL-012` | energy is normalized to sum(h^2) = 1 per channel        |
| `WEB-SPATIAL-013` | energy decay curve gives RT60 within ±20%               |
| `WEB-SPATIAL-014` | early reflection taps land at the right sample offsets  |
| `WEB-SPATIAL-015` | impulse response lengths follow Cafe < Concert < Hall   |
| `WEB-SPATIAL-021` | background music rooms decay as set, My Room < Café     |

## `test/unit/useArtColor.test.tsx`

| ID             | Use case                                                                         |
| :------------- | :------------------------------------------------------------------------------- |
| `WEB-GLOW-001` | a red cover gives a red glow, sampled once per cover                             |
| `WEB-GLOW-002` | no cover, a cover that fails to load and a grey cover all keep the fixed colours |
| `WEB-GLOW-003` | Now Playing paints its two main glows in the cover colour                        |

## `test/unit/waveform.test.tsx`

| ID             | Use case                                                                                |
| :------------- | :-------------------------------------------------------------------------------------- |
| `WEB-WAVE-001` | a placeholder is drawn dimmed, and bars turn real as the song plays past them           |
| `WEB-WAVE-002` | once every bar is heard the waveform is uploaded, once, and drawn without dimming       |
| `WEB-WAVE-003` | a guest keeps the full waveform; it is uploaded the next time the song shows, signed in |
| `WEB-WAVE-004` | a real waveform from the backend is drawn as it is, and nothing is sampled              |
| `WEB-WAVE-005` | device files keep their own waveform and never ask the backend                          |
| `WEB-WAVE-006` | a bar is as tall as the music is loud, not as its loudest sample                        |
| `WEB-WAVE-007` | heard bars are saved at most once a minute, with 3 decimals                             |
| `WEB-WAVE-008` | a waveform the backend has taken is not kept on the device                              |

## `test/unit/favourites.test.tsx`

| ID            | Use case                                                                                        |
| :------------ | :---------------------------------------------------------------------------------------------- |
| `WEB-FAV-001` | the heart flips before the server answers                                                       |
| `WEB-FAV-002` | a failed save rolls the heart back to the server value and rethrows                             |
| `WEB-FAV-003` | a failed un-heart returns to the previous local choice, not the stale server value              |
| `WEB-FAV-004` | tells saved-listeners only after the server accepted the change                                 |
| `WEB-FAV-005` | without a local change, the server value is used as is                                          |
| `WEB-FAV-006` | every heart for the same song updates together                                                  |
| `WEB-FAV-007` | a guest is sent to sign up, and the heart is saved after signing in                             |
| `WEB-FAV-008` | a toggle that fails on the server shows the old state again                                     |
| `WEB-FAV-009` | no track id means not favourite and a no-op toggle                                              |
| `WEB-FAV-010` | useFavouriteLookup re-renders lists when any heart changes                                      |
| `WEB-FAV-011` | a song from search shows a filled heart when the account likes it                               |
| `WEB-FAV-012` | un-hearting a liked song empties every heart for it; signing out forgets the list               |
| `WEB-FAV-013` | a token refresh for the same account loads nothing again; a failed load keeps the old behaviour |
| `WEB-FAV-014` | a failed heart shows an error toast whose Retry saves it again                                  |

## `test/unit/hooks.test.tsx`

| ID             | Use case                                                                             |
| :------------- | :----------------------------------------------------------------------------------- |
| `WEB-HOOK-001` | starts loading, then exposes the data                                                |
| `WEB-HOOK-002` | exposes a failure as error and stops loading                                         |
| `WEB-HOOK-003` | refetch runs the request again and clears the previous error                         |
| `WEB-HOOK-004` | when disabled it does not call and shows the initial data                            |
| `WEB-HOOK-005` | drops a slow response that arrives after the inputs changed                          |
| `WEB-HOOK-006` | useDebounce only passes on the last value after the delay                            |
| `WEB-HOOK-007` | useSearch sends one trimmed request for the settled query                            |
| `WEB-HOOK-008` | useSearch sends nothing for a blank query                                            |
| `WEB-HOOK-009` | useAuth follows sign-in and sign-out                                                 |
| `WEB-HOOK-010` | account-only lists are not requested for a guest                                     |
| `WEB-HOOK-011` | account data loads after sign-in and is cleared on sign-out                          |
| `WEB-HOOK-012` | a user's own playlist comes from /me, a public one from the catalog                  |
| `WEB-HOOK-013` | a guest opening someone's own-playlist link makes no /me request                     |
| `WEB-HOOK-014` | useMyPlaylists refetches when playlists change anywhere in the app                   |
| `WEB-HOOK-015` | the favourites list refetches after a heart is saved elsewhere                       |
| `WEB-HOOK-016` | lyrics for a local file are never requested from the server                          |
| `WEB-HOOK-017` | lyrics requests name the song; errors surface as the hook error                      |
| `WEB-HOOK-018` | useLibrarySongs paging and loadAll                                                   |
| `WEB-P2-023`   | usePagedList with a cacheKey shows the cached pages at once, then refreshes          |
| `WEB-P2-024`   | invalidatePagedCache drops a cached list, so reopening it loads again                |
| `WEB-HOOK-019` | useLibrarySongs: enabled=false prevents fetching                                     |
| `WEB-HOOK-020` | useNotPlayedLately: fetches when signed in and enabled, skips for guests or disabled |
| `WEB-HOOK-021` | useSavedPlaylists refetches when playlists change anywhere in the app                |
| `WEB-HOOK-022` | useRecentlyPlayed and useMostPlayed refetch when history is cleared                  |

## `test/unit/sharedHelpers.test.ts`

| ID           | Use case                                                                                                      |
| :----------- | :------------------------------------------------------------------------------------------------------------ |
| `WEB-P5-001` | DEFAULT_GENRES is the server list, genreQuery falls back to the name, genreName translates only known genres  |
| `WEB-P5-002` | hasInternet honours navigator.onLine only when asked, and probes both endpoints                               |
| `WEB-P5-003` | formatDuration treats bad input as 0:00, and formatBytes keeps both apps rounding styles                      |
| `WEB-P5-004` | createAccountGate runs signed-in actions at once and parks a guest action until taken                         |
| `WEB-P5-005` | appendPageItems dedupes by id, asError wraps, keepsCached keeps network failures, bounded cache evicts oldest |

## `test/unit/lib.test.ts`

| ID            | Use case                                                                                                           |
| :------------ | :----------------------------------------------------------------------------------------------------------------- |
| `WEB-LIB-001` | the web build has no local library, offline mode, native EQ or update check, and includes admin and the intro page |
| `WEB-LIB-002` | cn merges Tailwind classes and knows the custom type scale is a size, not a colour                                 |
| `WEB-LIB-003` | formatDuration shows m:ss and treats bad input as 0:00                                                             |
| `WEB-LIB-004` | formatBytes picks KB, MB or GB                                                                                     |
| `WEB-LIB-005` | placeholder waveforms are bounded and repeatable per seed                                                          |
| `WEB-LIB-006` | reports offline immediately when the browser says so, without probing                                              |
| `WEB-LIB-007` | is online when either probe answers                                                                                |
| `WEB-LIB-008` | is offline when both probes fail or time out                                                                       |
| `WEB-LIB-009` | sends an error with its type, stack and page                                                                       |
| `WEB-LIB-010` | turns strings and objects into readable messages                                                                   |
| `WEB-LIB-011` | ignores aborts, ResizeObserver noise and network failures                                                          |
| `WEB-LIB-012` | sends nothing while offline                                                                                        |
| `WEB-LIB-013` | the same message is sent at most once a minute, and at most 20 per page                                            |
| `WEB-LIB-014` | catches uncaught errors and unhandled rejections, but not failed image loads                                       |
| `WEB-LIB-015` | picks web, tablet or phone by width and follows resizes                                                            |
| `WEB-LIB-016` | turns GitHub's generated notes into headings and items without links or authors                                    |
| `WEB-LIB-017` | a wide window shorter than 640 px gets the tablet shell, so its player bar stays on screen                         |
| `WEB-LIB-018` | a screen whose chunk fails to load is reported with its name                                                       |
| `WEB-LIB-019` | sends nothing while Send error reports is off, and resumes once it is back on                                      |

## `test/unit/reducedMotion.test.tsx`

| ID           | Use case                                                                                  |
| :----------- | :---------------------------------------------------------------------------------------- |
| `WEB-P2-012` | styles.css stops app transitions and animations under prefers-reduced-motion              |
| `WEB-P2-013` | the app mounts motion under a user reduced-motion config, and the body stays unselectable |

## `test/unit/textUtilities.test.ts`

| ID           | Use case                                                                        |
| :----------- | :------------------------------------------------------------------------------ |
| `WEB-PL-001` | every text-<name> class in src is a defined @utility, colour class or built-in  |
| `WEB-PL-002` | the guard catches a fake text-<name> utility on a sample string                 |
| `WEB-PL-003` | hover-reveal shows on touch screens and under keyboard focus, outside any layer |
| `WEB-P2-025` | every tappable class has a short transition, a token press and a hover state    |
| `WEB-P2-036` | hard-coded #060607 / blob+gradient hex / text-[10px]/[9px] use defined tokens   |

## `test/unit/installId.test.ts`

| ID             | Use case                                                                         |
| :------------- | :------------------------------------------------------------------------------- |
| `WEB-INST-001` | creates a v4 UUID on first call and returns the same id on every subsequent call |
| `WEB-INST-002` | reuses the stored id across module reloads (persists in localStorage)            |
| `WEB-INST-003` | a storage error still gives a valid id for the session                           |
| `WEB-INST-004` | api.ts sends X-Sonare-Install next to X-Sonare-Client on every request           |
| `WEB-INST-005` | auth.ts sends X-Sonare-Install on login and register requests                    |
| `WEB-INST-006` | errorReporting.ts sends X-Sonare-Install on client-error reports                 |
| `WEB-INST-007` | caches the id in memory and avoids reading localStorage on repeated calls        |

## `test/unit/player.test.ts`

| ID               | Use case                                                                                            |
| :--------------- | :-------------------------------------------------------------------------------------------------- |
| `WEB-PLAYER-001` | resolves a stream at the chosen quality, points the element at it and plays                         |
| `WEB-PLAYER-002` | keeps an absolute stream url as it is                                                               |
| `WEB-PLAYER-003` | reuses a fresh url for the same track, and re-resolves one about to expire                          |
| `WEB-PLAYER-004` | a slow answer for a track the user already skipped does not replace the new one                     |
| `WEB-PLAYER-005` | a stream that cannot be resolved says why, by its error code                                        |
| `WEB-PLAYER-006` | reports buffering between waiting and playing                                                       |
| `WEB-PLAYER-007` | flags a muxed (video) fallback stream                                                               |
| `WEB-PLAYER-008` | a media error re-resolves the url once without showing an error                                     |
| `WEB-PLAYER-009` | a second media error on the same track shows "Playback failed"                                      |
| `WEB-PLAYER-010` | retry fetches a fresh url and plays again, even after giving up                                     |
| `WEB-PLAYER-011` | a blocked autoplay asks the user to press play instead of reporting a failure                       |
| `WEB-PLAYER-012` | toggle plays when paused and pauses when playing; does nothing with no track                        |
| `WEB-PLAYER-013` | seek clamps to the track and waits for a known duration                                             |
| `WEB-PLAYER-014` | notifies ended-listeners when a track finishes                                                      |
| `WEB-PLAYER-015` | a playback listener gets the current state at once and stops after unsubscribing                    |
| `WEB-PLAYER-016` | clamps, applies and remembers the volume                                                            |
| `WEB-PLAYER-017` | mute goes to 0 and unmute restores the previous level                                               |
| `WEB-PLAYER-018` | unmuting after muting by dragging to 0 goes back to full volume                                     |
| `WEB-PLAYER-019` | starts at the remembered volume; bad or out-of-range values fall back safely                        |
| `WEB-PLAYER-020` | gapless: the next song waits ready in a second element and starts as this one ends                  |
| `WEB-PLAYER-021` | with gapless and crossfade off, the next stream is looked up ahead and used                         |
| `WEB-PLAYER-022` | skipping to the prepared song takes it over without loading it again                                |
| `WEB-PLAYER-023` | a prepared song that is no longer next is dropped; one that fails loads at its turn                 |
| `WEB-PLAYER-024` | nothing of the next song is fetched until 15 s before this one ends                                 |
| `WEB-PLAYER-025` | a saved song plays from the song cache without a stream lookup; others are tagged to be saved       |
| `WEB-PLAYER-026` | a song that can't load stops the one being left and says why in plain words                         |
| `WEB-PLAYER-027` | tells failure listeners once a song is given up on, not for a recovered error or a blocked autoplay |
| `WEB-PLAYER-028` | a stream error mid-song carries on from the same second, still playing                              |
| `WEB-PLAYER-029` | a paused song stays paused at its second after a stream error, ready to play                        |
| `WEB-PLAYER-030` | a seek during the retry wins, before and after the fresh stream is found                            |
| `WEB-PLAYER-031` | pause and play during the retry decide whether the song plays when it is back                       |
| `WEB-PLAYER-032` | another song chosen during the retry plays from its start; the old one stays gone                   |
| `WEB-PLAYER-033` | an error before a resumed song could seek still starts it where it was asked to                     |
| `WEB-PLAYER-034` | a retry that finds no stream says why, stopped, and tells failure listeners once                    |
| `WEB-PLAYER-035` | Retry carries on from the second the song failed at, playing                                        |
| `WEB-PLAYER-036` | Retry keeps the second when the fresh stream dies at once or none is found                          |
| `WEB-PLAYER-037` | a seek, a pause or another song during Retry wins                                                   |
| `WEB-PLAYER-038` | a song asked for part-way that found no stream starts there on Retry                                |
| `WEB-PLAYER-039` | the play button works while Retry looks for a stream, even with nothing loaded                      |

## `test/unit/streamPlayback.test.ts`

| ID               | Use case                                                                                                 |
| :--------------- | :------------------------------------------------------------------------------------------------------- |
| `WEB-STREAM-001` | a start position past the downloaded part waits for it, then plays from there                            |
| `WEB-STREAM-002` | a seek by the user still lands just before the downloaded end, and cancels a waiting start               |
| `WEB-STREAM-003` | a paused wait starts nothing; the finished download releases it at the right place                       |
| `WEB-STREAM-004` | a whole file never waits, even for a position past its end                                               |
| `WEB-STREAM-005` | a seek far ahead plays from a stretch fetched for it; a seek back to before it waits for the start again |
| `WEB-STREAM-006` | paused, a replaced stretch keeps the position and stays paused; one to the end plays out                 |

## `test/unit/plays-sync.test.ts`

| ID             | Use case                                                                            |
| :------------- | :---------------------------------------------------------------------------------- |
| `WEB-PLAY-001` | a guest listening records nothing                                                   |
| `WEB-PLAY-002` | a long song counts after 30 seconds, not before                                     |
| `WEB-PLAY-003` | a short song counts at half its length; an unknown length waits 30 seconds          |
| `WEB-PLAY-004` | one listen counts once; a replay counts again                                       |
| `WEB-PLAY-005` | local files are sent by fingerprint and server tracks by bare id                    |
| `WEB-PLAY-006` | each account only uploads its own plays (plus untagged older ones)                  |
| `WEB-PLAY-007` | removing uploaded plays keeps ones recorded meanwhile                               |
| `WEB-PLAY-008` | unreadable stored plays are treated as none                                         |
| `WEB-PLAY-009` | a play carries what the app knows about the song, for one the backend never saw     |
| `WEB-PLAY-030` | says once per listen that a song was heard, for guests too                          |
| `WEB-SYNC-001` | a counted play uploads straight away in Online Mode and leaves the queue            |
| `WEB-SYNC-002` | Offline Mode holds plays, and switching to Online uploads them and refreshes lists  |
| `WEB-SYNC-003` | with the network down nothing is sent; the online event sends it                    |
| `WEB-SYNC-004` | a server error keeps the plays and retries with backoff                             |
| `WEB-SYNC-005` | plays the server rejects outright (4xx) are dropped instead of retried forever      |
| `WEB-SYNC-006` | an auth failure (401) keeps the plays for later                                     |
| `WEB-SYNC-007` | plays counted during an upload go up in one follow-up request                       |
| `WEB-SYNC-008` | useSyncStatus reports waiting plays for the signed-in account                       |
| `WEB-SYNC-009` | signing in uploads what that account has waiting                                    |
| `WEB-SYNC-010` | a long offline stretch uploads in batches of at most 100 plays                      |
| `WEB-SYNC-011` | a refused batch is split: too large goes up in halves, only the bad play is dropped |

## `test/unit/settings.test.ts`

| ID            | Use case                                                                               |
| :------------ | :------------------------------------------------------------------------------------- |
| `WEB-SET-001` | starts from the documented defaults                                                    |
| `WEB-SET-002` | a guest change applies locally and sends nothing while signed out                      |
| `WEB-SET-003` | quick successive changes are sent once, with only the changed fields                   |
| `WEB-SET-004` | a failed save keeps the local value                                                    |
| `WEB-SET-005` | loading merges the account settings and drops values this build does not know          |
| `WEB-SET-006` | a guest does not ask for account settings, but signing in loads them                   |
| `WEB-SET-007` | a failed load is tried again on the next sign-in                                       |
| `WEB-SET-008` | useSettings re-renders with every change                                               |
| `WEB-SET-009` | settings are kept on the device across restarts, for guests too                        |
| `WEB-SET-010` | a change made offline reaches the account when the network is back                     |
| `WEB-SET-011` | a guest's changes go to the account on sign-in and win over its copy                   |
| `WEB-SET-012` | changes waiting for one account are not sent to another                                |
| `WEB-SET-013` | another device's change arrives every 60 s while visible, and on coming back into view |

## `test/unit/store.test.ts`

| ID              | Use case                                                                     |
| :-------------- | :--------------------------------------------------------------------------- |
| `WEB-STORE-001` | keeps the typed query and chosen type                                        |
| `WEB-STORE-002` | a search goes loading → done and remembers what the results are for          |
| `WEB-STORE-003` | a slow answer to an older search does not overwrite the newer one            |
| `WEB-STORE-004` | coming back to the same search does not refetch, but a failed one is retried |
| `WEB-STORE-005` | starts empty                                                                 |
| `WEB-STORE-006` | opens, closes and toggles the queue panel and the sidebar                    |
| `WEB-STORE-007` | the search survives a reload for this tab only                               |
| `WEB-STORE-008` | an unknown saved search type is ignored                                      |
| `WEB-STORE-009` | the collapsed sidebar is remembered across restarts                          |
| `WEB-STORE-010` | a toast shows, then dismisses itself after its duration                      |
| `WEB-STORE-011` | keeps only the three newest toasts and can dismiss one early                 |

## `test/unit/tags.test.ts`

| ID            | Use case                                                                                |
| :------------ | :-------------------------------------------------------------------------------------- |
| `WEB-TAG-001` | reads "Artist - Title" and uses the parent folder as the album                          |
| `WEB-TAG-002` | removes download-site stamps, NULs and extra spaces                                     |
| `WEB-TAG-015` | strips ".info" download-site stamps completely                                          |
| `WEB-TAG-003` | reads title, artist, album, year and genre from ID3v2.3 frames                          |
| `WEB-TAG-004` | uses TLEN for the duration when present                                                 |
| `WEB-TAG-005` | works out a CBR duration from the bitrate and file size                                 |
| `WEB-TAG-006` | prefers the Xing frame count for VBR files                                              |
| `WEB-TAG-007` | reads only the tag and the first frame, not the whole file                              |
| `WEB-TAG-016` | ID3v2.4: synchsafe frame sizes, UTF-16BE text and TDRC dates                            |
| `WEB-TAG-017` | ID3v2.2: three-letter frames with 3-byte sizes                                          |
| `WEB-TAG-018` | an extended ID3 header is skipped before the frames                                     |
| `WEB-TAG-019` | MPEG-2 (22.05 kHz) files get a duration from their bitrate                              |
| `WEB-TAG-020` | Ogg Vorbis: tags from the comment header, duration at the stream's own sample rate      |
| `WEB-TAG-021` | MP4 with a 64-bit atom size and a version-1 mvhd                                        |
| `WEB-TAG-008` | FLAC: duration from STREAMINFO and tags from Vorbis comments                            |
| `WEB-TAG-009` | Ogg Opus: tags from OpusTags and duration from the last granule at 48 kHz               |
| `WEB-TAG-010` | MP4/M4A: finds moov after mdat, reads mvhd duration and ilst tags                       |
| `WEB-TAG-011` | recognises the container by its bytes, not the extension                                |
| `WEB-TAG-012` | WAV and WebM get a codec only; unknown files get nothing                                |
| `WEB-TAG-013` | a reader that fails mid-way falls back to no tags instead of throwing                   |
| `WEB-TAG-014` | a truncated ID3 tag keeps whatever frames were complete                                 |
| `WEB-TAG-022` | a Sonare download without tags names its artist and title, not its id                   |
| `WEB-TAG-023` | ID3v2.3/2.4 APIC: extracts cover image and prefers front cover (type 3)                 |
| `WEB-TAG-024` | ID3v2.2 PIC: extracts picture data and format                                           |
| `WEB-TAG-025` | FLAC: extracts picture from PICTURE block                                               |
| `WEB-TAG-026` | Ogg Vorbis/Opus: extracts picture from METADATA_BLOCK_PICTURE, also when it spans pages |
| `WEB-TAG-027` | MP4: extracts covr image from ilst data atom                                            |

## `test/components/dialogs-select.test.tsx`

| ID               | Use case                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `WEB-DIALOG-001` | a prompt suggests a name, submits the trimmed text with Enter, and closes                      |
| `WEB-DIALOG-002` | a blank name cannot be submitted; Cancel, Escape and the backdrop all cancel                   |
| `WEB-DIALOG-003` | Escape on a dialog does not reach the shortcuts underneath                                     |
| `WEB-DIALOG-004` | a confirm shows its text, focuses Cancel when it destroys something, and answers true or false |
| `WEB-DIALOG-005` | opening a dialog cancels the one already open; cancelOpenDialog closes it                      |
| `WEB-DIALOG-006` | the playlist picker adds the songs to a playlist and says so                                   |
| `WEB-DIALOG-007` | the picker creates a playlist by name and adds to it; failures keep it open                    |
| `WEB-P2-032`     | the add-to-playlist picker shows skeleton rows while loading, then an empty state              |
| `WEB-DIALOG-008` | a closed dialog gives focus back to the control that opened it                                 |
| `WEB-P2-003`     | Tab stays inside the dialog: it wraps from the last control to the first and back              |
| `WEB-DIALOG-009` | Shift+Tab as the Linux window reports it (key Unidentified, code Tab) also wraps               |
| `WEB-SELECT-001` | shows the chosen option; the list marks it and picking another changes it                      |
| `WEB-SELECT-002` | picking the current option changes nothing                                                     |
| `WEB-SELECT-003` | works from the keyboard: arrows open and move, Enter picks, Escape closes back to the trigger  |
| `WEB-SELECT-004` | Space in the list picks instead of reaching the player shortcuts; a click outside closes it    |
| `WEB-SELECT-005` | a custom trigger and options with details and icons                                            |
| `WEB-SELECT-006` | hovering an option or scrolling the list keeps it open; scrolling the page closes it           |
| `WEB-SELECT-007` | Shift+Tab as the Linux window reports it (key Unidentified, code Tab) closes the list          |

## `test/components/queue-history.test.tsx`

| ID           | Use case                                                           |
| ------------ | ------------------------------------------------------------------ |
| `WEB-QH-001` | up next shows 10 of a 15-entry queue and the right ones            |
| `WEB-QH-002` | up next shows 3 when only 3 follow                                 |
| `WEB-QH-003` | panel shows exactly the 2 before the current one in order          |
| `WEB-QH-004` | panel shows 1 when current is index 1, and none at index 0         |
| `WEB-QH-005` | clicking a played row calls playAt with its queue index            |
| `WEB-QH-006` | offline mode leaves out entries without a local copy in both lists |
| `WEB-QH-007` | the panel says how many songs come next and how long they run      |

## `test/desktop/download-artwork.test.ts`

| ID              | Use case                                                                            |
| --------------- | ----------------------------------------------------------------------------------- |
| `WEB-DLART-001` | a download handed its cover saves it as a file:// cover beside the server thumbnail |
| `WEB-DLART-002` | one without keeps the server thumbnail                                              |
| `WEB-DLART-003` | trackArtwork prefers the download's cover over the thumbnail                        |
| `WEB-DLART-004` | an old entry without the field gets filled on first use, read once                  |
| `WEB-DLART-005` | an old entry without embedded art is checked once and keeps the thumbnail           |

## `test/desktop/library.test.tsx`

| ID        | Use case                                                                                |
| --------- | --------------------------------------------------------------------------------------- |
| `DSK-051` | folders open from the Songs view only; the sidebar picks the view, so there are no tabs |
| `DSK-052` | an old ?view=folders link opens the Songs tab                                           |

## `test/desktop/relink.test.ts`

| ID               | Use case                                                                                          |
| :--------------- | :------------------------------------------------------------------------------------------------ |
| `WEB-RELINK-001` | idInFileName extracts the YouTube id from a file name and null for other files                    |
| `WEB-RELINK-002` | a file named with the Sonare pattern gets serverId set in the index                               |
| `WEB-RELINK-003` | localIdFor finds a relinked file so the player uses the local copy                                |
| `WEB-RELINK-004` | an unchanged file keeps its serverId across a rescan without re-reading tags                      |
| `WEB-RELINK-005` | downloadedEntries returns all files whose names embed a server id                                 |
| `WEB-RELINK-006` | a file without a Sonare id in its name is not returned by downloadedEntries                       |
| `WEB-RELINK-007` | a scan that finds a download the list forgot adds it to Downloads once, and a rescan adds nothing |

## `test/unit/autoplay.test.ts`

| ID             | Use case                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------- |
| `WEB-AUTO-001` | fewer than 10 songs left asks for similar songs using the last catalog song as seed      |
| `WEB-AUTO-002` | 10 or more songs left does not ask for similar songs                                     |
| `WEB-AUTO-003` | repeat all or repeat one does not ask for similar songs                                  |
| `WEB-AUTO-004` | asks once per (playing entry, queue length) key, avoiding loops if 0 songs returned      |
| `WEB-AUTO-005` | stale answer dropped if playing song changed during fetch                                |
| `WEB-AUTO-006` | seed selection: finds last catalog song at or after index or falls back to current track |
| `WEB-AUTO-007` | a seed that fails or has nothing new falls back to the queue's earlier catalog songs     |
| `WEB-AUTO-008` | an answer that gave nothing is asked again when the next song starts                     |
| `WEB-AUTO-009` | with nothing found it tries again by itself after a wait that doubles                    |
| `WEB-AUTO-010` | seek buttons jump inside the song and the saved step is one of the offered ones          |

## `test/unit/devicePrefs.test.ts`

| ID              | Use case                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------- |
| `WEB-PREFS-001` | start at the original lyrics with Autoplay on and 10 s seek buttons, and restore what was saved |
| `WEB-PREFS-002` | an unknown script or seek step, or unreadable storage, falls back to the defaults               |
| `WEB-PREFS-003` | every script offered is one the server accepts                                                  |

## `test/unit/recentPlays.test.ts`

| ID               | Use case                                                              |
| ---------------- | --------------------------------------------------------------------- |
| `WEB-RECENT-001` | starts empty and keeps the newest play first                          |
| `WEB-RECENT-002` | a repeat moves the song back to the front instead of listing it twice |
| `WEB-RECENT-003` | keeps the last 50, reads them back, and ignores unreadable storage    |

## `test/unit/sharedCatalog/catalog.test.ts`

| ID            | Use case                                                                                           |
| :------------ | :------------------------------------------------------------------------------------------------- |
| `WEB-CAT-001` | encodeCursor encodes a string to base64url with L. prefix, and returns undefined for empty input   |
| `WEB-CAT-002` | decodeCursor decodes an L. prefixed base64url cursor including UTF-8 characters                    |
| `WEB-CAT-003` | decodeCursor throws CatalogInputError when L. prefix is missing or cursor is malformed             |
| `WEB-CAT-004` | idHelpers extracts YouTube ID and strips yt: prefix, rejecting invalid prefixes                    |
| `WEB-CAT-005` | idHelpers parses channel and playlist IDs from URLs and constructs prefix identifiers              |
| `WEB-CAT-006` | directImageUrl returns raw direct image url and strips backend proxy prefix if present             |
| `WEB-CAT-007` | trackThumbUrl produces canonical YouTube thumbnail URL from video ID                               |
| `WEB-CAT-008` | sizedImageUrl resizes image URLs and skips signed URLs with rs query parameter                     |
| `WEB-CAT-009` | cleanTitle strips video badges, audio indicators, and extraneous whitespace                        |
| `WEB-CAT-010` | cleanArtist strips Topic suffix and trims uploader name                                            |
| `WEB-CAT-011` | normalizeStreamToTrack maps Piped Streams object to Sonare Track with direct image URLs and codecs |
| `WEB-CAT-012` | normalizeStreamItemToTrack converts search stream item to Track                                    |
| `WEB-CAT-013` | normalizeStreamItemToArtist converts channel item to Artist                                        |
| `WEB-CAT-014` | normalizeStreamItemToAlbum converts playlist item to Album                                         |
| `WEB-CAT-015` | normalizeChannelToArtist converts Channel to Artist and assigns artwork route                      |
| `WEB-CAT-016` | normalizePlaylistToAlbum extracts release year from description and determines uploader            |
| `WEB-CAT-017` | selectBestAudioStream picks highest bitrate stream for high quality                                |
| `WEB-CAT-018` | selectBestAudioStream picks medium bitrate stream for medium and auto quality                      |
| `WEB-CAT-019` | selectBestAudioStream filters by format when specified                                             |
| `WEB-CAT-020` | selectBestAudioStream falls back to videoStreams when audioStreams is empty                        |
| `WEB-CAT-021` | toStreamInfo maps Piped stream to Sonare StreamInfo with bitrate in kbps                           |
| `WEB-CAT-022` | suggestions returns query suggestions and validates non-empty query                                |
| `WEB-CAT-023` | search queries specific type and encodes pagination cursor                                         |
| `WEB-CAT-024` | search aggregates songs, albums, artists, and playlists when type is all                           |
| `WEB-CAT-025` | search throws CatalogInputError on invalid query or invalid type                                   |
| `WEB-CAT-026` | trending filters out non-music streams and returns normalized tracks                               |
| `WEB-CAT-027` | trending falls back to music search when raw trending has fewer items than limit                   |
| `WEB-CAT-028` | trending rethrows source error when both trending and search fail                                  |
| `WEB-CAT-029` | album fetches playlist and returns normalized album                                                |
| `WEB-CAT-030` | albumTracks supports pagination via cursor                                                         |
| `WEB-CAT-031` | artist returns artist metadata with following set to false                                         |
| `WEB-CAT-032` | artistTopTracks falls back to search when artist channel has no related streams                    |
| `WEB-CAT-033` | artistAlbums fetches from channel tab or falls back to search                                      |
| `WEB-CAT-034` | playlist and playlistTracks return metadata and tracks                                             |
| `WEB-CAT-035` | track resolves best audio stream codec and bitrate, and stream returns StreamInfo                  |
| `WEB-CAT-036` | stream throws SourceError when no audio or video streams are available                             |
| `WEB-CAT-085` | parseYouTubeLink parses YouTube URLs across all supported forms or returns null                    |
| `WEB-CAT-088` | relatedTracks keeps 1 to 15 minute songs, without the seed or repeats                              |

## `test/unit/sharedCatalog/youtubeiSource.test.ts`

| ID            | Use case                                                                                                          |
| :------------ | :---------------------------------------------------------------------------------------------------------------- |
| `WEB-CAT-037` | getStream maps VISIONOS response to Piped Streams shape                                                           |
| `WEB-CAT-038` | getStream tries clients in order and uses first success                                                           |
| `WEB-CAT-039` | getStream skips formats without a url                                                                             |
| `WEB-CAT-040` | getStream maps codec and format correctly                                                                         |
| `WEB-CAT-041` | getStream throws blocked when all clients return LOGIN_REQUIRED                                                   |
| `WEB-CAT-042` | getStream throws not_found for ERROR status                                                                       |
| `WEB-CAT-043` | getStream throws unavailable on network error                                                                     |
| `WEB-CAT-044` | getStream contentLength is -1 when unknown                                                                        |
| `WEB-CAT-045` | search songs maps to Piped StreamItem with correct url and artist                                                 |
| `WEB-CAT-046` | search songs joins multiple artist names with comma                                                               |
| `WEB-CAT-047` | search albums extracts OLAK playlist id from overlay                                                              |
| `WEB-CAT-048` | search albums skips items without OLAK id                                                                         |
| `WEB-CAT-049` | search artists maps to channel StreamItem with subscriberCount                                                    |
| `WEB-CAT-050` | search playlists strips VL prefix from id                                                                         |
| `WEB-CAT-051` | search returns nextpage with continuation token and filter                                                        |
| `WEB-CAT-052` | search returns null nextpage when no continuation                                                                 |
| `WEB-CAT-053` | suggestions extracts plain strings from SearchSuggestion items                                                    |
| `WEB-CAT-054` | suggestions extracts strings from MusicResponsiveListItem in second section                                       |
| `WEB-CAT-055` | suggestions wraps network error as SourceError unavailable                                                        |
| `WEB-CAT-056` | unimplemented methods throw SourceError unavailable                                                               |
| `WEB-CAT-057` | getStream selects largest thumbnail by width                                                                      |
| `WEB-CAT-058` | getStream falls through client with no audio formats to next client                                               |
| `WEB-CAT-059` | search wraps network error as SourceError unavailable                                                             |
| `WEB-CAT-060` | getStream uses muxed formats in videoStreams when present                                                         |
| `WEB-CAT-061` | placeholderPeaks produces deterministic waveform matching pinned literal array for yt:NJAv_7lHUIU                 |
| `WEB-CAT-062` | resamplePeaks downsamples with max-pooling when shrinking                                                         |
| `WEB-CAT-063` | resamplePeaks upsamples with linear interpolation when growing and handles edge cases                             |
| `WEB-CAT-081` | recordPeak fills the bars a stretch of the song touches, keeping each bar's loudest level                         |
| `WEB-CAT-082` | a waveform is finished only when every bar is heard, scaled so the loudest is 1                                   |
| `WEB-CAT-083` | mergeHeardPeaks draws heard bars scaled to the loudest, the placeholder elsewhere                                 |
| `WEB-CAT-084` | trending and search answers are reused until they expire; failures are not kept                                   |
| `WEB-CAT-064` | playlist maps playlist details and video items to Piped Playlist shape                                            |
| `WEB-CAT-065` | playlist strips VL prefix from playlist ID                                                                        |
| `WEB-CAT-066` | playlistNextPage fetches continuation items and returns nextpage cursor                                           |
| `WEB-CAT-067` | playlistNextPage handles last page with null nextpage                                                             |
| `WEB-CAT-068` | channel maps channel metadata, tabs, and relatedStreams                                                           |
| `WEB-CAT-069` | channel for Topic channel returns empty relatedStreams                                                            |
| `WEB-CAT-070` | channelTabs fetches albums tab and maps OLAK playlists to ChannelTabItem                                          |
| `WEB-CAT-071` | searchNextPage uses continuation token and returns mapped StreamItems                                             |
| `WEB-CAT-072` | trending delegates to getTrending when available or throws unavailable                                            |
| `WEB-CAT-073` | channel strips yt: prefix from artist ID                                                                          |
| `WEB-CAT-074` | getStream switches to a fresh session when the probe reports limited (403) urls; probes the top-bitrate audio url |
| `WEB-CAT-075` | getStream gives up as SourceError 'blocked' after three sessions of limited urls                                  |
| `WEB-CAT-076` | getStream without a probe returns the first session's urls unchecked                                              |
| `WEB-CAT-077` | a probe network error moves getStream on to a fresh session                                                       |
| `WEB-CAT-078` | after a session switch, later calls (search) go through the new session                                           |
| `WEB-CAT-079` | refresh() starts a fresh session; no-op without newSession                                                        |
| `WEB-CAT-080` | probeRange reads 1 KB past the first 1.2 MB, or the last 1 KB of a short file                                     |
| `WEB-CAT-086` | a playlist that says it has no more songs gets no next page, whatever other tokens its page has                   |
| `WEB-CAT-087` | related maps YouTube Music's up-next automix to stream items                                                      |

## `test/unit/sharedCatalog/artColor.test.ts`

| ID              | Use case                                                                 |
| :-------------- | :----------------------------------------------------------------------- |
| `ART-COLOR-001` | a mostly grey cover with a red logo glows red                            |
| `ART-COLOR-002` | a black-and-white cover gives null so the fixed colours stay             |
| `ART-COLOR-003` | clamps a very dark or very light colour to one that reads on the dark UI |
| `ART-COLOR-004` | averages hues across 0°, and ignores transparent pixels                  |
| `ART-COLOR-005` | decodes the base64 RGBA Android sends                                    |
| `ART-COLOR-006` | reads the hue of a picked colour for the Adaptive theme                  |

## `test/unit/sharedCatalog/sharedAi.test.ts`

| ID           | Use case                                                                                                      |
| :----------- | :------------------------------------------------------------------------------------------------------------ |
| `WEB-AI-001` | looksMessy flags upload-style titles and leaves Topic channels and plain titles alone                         |
| `WEB-AI-002` | applyTitleFix returns a known fix, else the input, and notes messy songs once                                 |
| `WEB-AI-003` | takePendingTitles spaces retries and gives up after three tries                                               |
| `WEB-AI-004` | normalizeStreamItemToTrack shows a fix in place of the raw title and artist                                   |
| `WEB-AI-005` | bestMatch needs the title, prefers the artist, and skips unrelated results                                    |
| `WEB-AI-006` | resolvePicks keeps found picks in order, once each, skipping failures and excluded ids                        |
| `WEB-AI-007` | startTitleSync sends noted songs in batches while enabled, applies the answer, and saves it                   |
| `WEB-AI-008` | searchPlanSongs takes the first songs of each query in order, each song once by id and by title and artist    |
| `WEB-AI-009` | shortTitlesFor selects messy titles and titles longer than 40 characters, including live and katha broadcasts |
| `WEB-AI-010` | shortTitlesFor skips local songs, short clean titles, and songs with known fixes                              |
| `WEB-AI-011` | shortTitlesFor sends in chunks of 50 with at most 3 in parallel, updates registry, and resolves Map           |
| `WEB-AI-012` | shortTitlesFor resolves with completed fixes upon timeout and never rejects on chunk failure                  |

## `test/screens/ai-features.test.tsx`

| ID             | Use case                                                                                         |
| :------------- | :----------------------------------------------------------------------------------------------- |
| `WEB-AIUI-001` | with AI off, or signed out, there is no AI on Home, Search or Playlists, and nothing asks the AI |
| `WEB-AIUI-002` | an AI_UNAVAILABLE answer turns the AI features off                                               |
| `WEB-AIUI-003` | shows the songs found for the picks, with their reasons, once per session                        |
| `WEB-AIUI-004` | shows nothing for no picks, an error, or fewer than 3 songs found                                |
| `WEB-AIUI-005` | asks only when tapped, runs the plan’s searches and lists their songs once each                  |
| `WEB-AIUI-006` | a failed AI search says so in one line                                                           |
| `WEB-AIUI-007` | makes the playlist from the songs found and opens it                                             |
| `WEB-AIUI-008` | too few songs found: says so and makes nothing                                                   |
| `WEB-AIUI-009` | Cancel while the AI is thinking closes it and makes nothing                                      |
| `WEB-P2-004`   | the AI dialog is one labelled modal; Escape closes it and focus returns to its button            |

## `test/screens/ai-admin.test.tsx`

| ID              | Use case                                                         |
| :-------------- | :--------------------------------------------------------------- |
| `WEB-AIADM-001` | lists providers in order with their status and never a key       |
| `WEB-AIADM-002` | with nothing answering it says AI is hidden in the apps          |
| `WEB-AIADM-003` | adds a provider with its key, and an edit without a key keeps it |
| `WEB-AIADM-004` | check now, disable, move and delete call the backend             |
| `WEB-AIADM-005` | shows calls, tokens in and out, by provider and by feature       |

## `test/screens/piped-hosts-admin.test.tsx`

| ID              | Use case                                                                                                        |
| :-------------- | :-------------------------------------------------------------------------------------------------------------- |
| `WEB-PHADM-001` | lists phones active first, with role, health, network, version and which one is in use                          |
| `WEB-PHADM-002` | says when traffic is on the env fallback or the Settings pin, and when there are no phones                      |
| `WEB-PHADM-003` | opening a phone shows its live status (battery, network, data, parts, checks, versions) and polls it while open |
| `WEB-PHADM-004` | a phone that can't be reached shows its registry data and "offline", not an error page; an old hostd warns      |
| `WEB-PHADM-005` | Connect, Disconnect, Run checks and Update parts call the phone, show its answer, and follow the live status    |
| `WEB-PHADM-006` | a check run shows the failing steps; while it runs the phone buttons wait                                       |
| `WEB-PHADM-007` | Make active, Make standby, priority, health check and remove (after a confirm) change the registry              |
| `WEB-PHADM-008` | a list that fails to load says so                                                                               |
| `WEB-PHADM-009` | a phones-only server with no phone says Piped is down                                                           |

## `test/screens/admin-analytics.test.tsx`

| ID            | Use case                                                                              |
| :------------ | :------------------------------------------------------------------------------------ |
| `WEB-ANL-001` | Overview renders DAU/WAU/MAU tiles with users and guests, and active in window        |
| `WEB-ANL-002` | Overview renders dual-series active users chart with users and guests                 |
| `WEB-ANL-003` | Overview renders active users by app and new users by app tables                      |
| `WEB-ANL-004` | ApiMetrics renders top 15 most used APIs table with method, route, calls, avg ms, p95 |
| `WEB-ANL-005` | ApiMetrics renders requests, errors, latency charts and status classes table          |
| `WEB-ANL-006` | Overview and ApiMetrics display empty state messages when data is empty               |

## `test/desktop/appUpdate.test.ts`

| ID        | Use case                                                                                                         |
| :-------- | :--------------------------------------------------------------------------------------------------------------- |
| `DSK-068` | versions compare by number, and a -dev build comes before its release                                            |
| `DSK-069` | the update is the newest version above this one, in the way this copy was installed                              |
| `DSK-070` | the install kind comes first: AppImage, the .deb in /opt/sonare, else the archive; Windows the setup or the .exe |
| `DSK-071` | checkForUpdate compares this app (1.2.0) with the builds uploaded on the admin page                              |
| `DSK-072` | a download lands in Downloads once its checksum matches, with progress, and can be opened                        |
| `DSK-073` | a download that does not match the uploaded file is thrown away                                                  |
| `DSK-074` | an AppImage is made executable, and odd characters in the name are made safe                                     |

## `test/desktop/inAppYoutube.test.ts`

| ID        | Use case                                                                                                              |
| :-------- | :-------------------------------------------------------------------------------------------------------------------- |
| `DSK-055` | curlFetch writes url, headers, and body to a -K config file with escaping and cleans up temp files                    |
| `DSK-056` | curlFetch parses status code, multi-hop headers, and binary body from curl output                                     |
| `DSK-057` | curlFetch throws on non-zero curl exit code and supports abort signals                                                |
| `DSK-058` | isInAppYoutubeAllowed returns true only in Neutralino window mode and respects admin kill-switch                      |
| `DSK-059` | loadCachedConfig and setAppConfig sync config with Neutralino storage and re-create catalog on client change          |
| `DSK-060` | streamCache downloads stream via curl with Range: bytes=0- into .part file and renames on success                     |
| `DSK-061` | streamCache deduplicates concurrent in-flight downloads for the same video and itag                                   |
| `DSK-062` | streamCache evicts oldest accessed files when total size exceeds 300 MB limit                                         |
| `DSK-063` | streamCache detects deleted files on disk and removes them from the cached index                                      |
| `DSK-078` | streamCache reports how much it holds, and clear empties it from disk                                                 |
| `DSK-079` | on Linux an in-app song starts from the first part of its download and grows to the whole file                        |
| `DSK-080` | runCommand gathers output and exit code, also from events sent before spawnProcess answers                            |
| `DSK-081` | curlFetch asks for compression when curl has zlib and drops the decoded body's encoding headers                       |
| `DSK-064` | player downloads direct YouTube stream into streamCache and decodes via Web Audio on Linux                            |
| `DSK-065` | player falls back to backend stream relay when direct YouTube stream download fails                                   |
| `DSK-066` | downloads manager routes YouTube stream chunk requests through curlFetch with Range headers                           |
| `DSK-067` | api catalog methods query inApp catalog first and fall back to backend endpoints on failure                           |
| `DSK-103` | a long stream comes in bounded 10 MB ranges (open-ended ones get throttled) and is appended whole                     |
| `DSK-104` | a seek far ahead fetches just the bytes it needs; a server that ignores the range is an error, and no temp files stay |
| `DSK-105` | opening the Windows setup closes Sonare, so the setup can replace it; other files leave it open                       |

## `test/desktop/setupOptions.test.ts`

| ID        | Use case                                                                                       |
| :-------- | :--------------------------------------------------------------------------------------------- |
| `DSK-113` | setup.ini gives the error-report choice; other values and keys are ignored                     |
| `DSK-114` | a setup that turned reports off turns the setting off once; turning it back on sticks          |
| `DSK-115` | no setup.ini (a portable copy, or the setup kept the default), or not Windows: nothing changes |
| `DSK-116` | the Windows app holds error reports until it has read the setup's choice                       |

## `test/desktop/tray.test.ts`

| ID        | Use case                                                                                              |
| :-------- | :---------------------------------------------------------------------------------------------------- |
| `DSK-083` | the tray shows the current track and Play or Pause, and greys the controls out when nothing is loaded |
| `DSK-084` | Play/Pause, Next and Previous in the tray reach the player until it unbinds                           |

## `test/desktop/mpris.test.ts`

| ID        | Use case                                                                                   |
| :-------- | :----------------------------------------------------------------------------------------- |
| `DSK-085` | starts one Python helper on Linux and hands its commands to the player until unbound       |
| `DSK-086` | tells the helper what is playing, once per change, including what played before it started |
| `DSK-087` | sends the position on a jump or every 5 s, as the helper keeps time by itself              |
| `DSK-088` | a helper that cannot run (no Python, no session bus) is left alone                         |
| `DSK-089` | does nothing outside the Linux window                                                      |
| `DSK-090` | the page pings its helper while it runs and stops it as the page goes                      |

## `test/app/restore.test.tsx`

| ID                | Use case                                                                     |
| :---------------- | :--------------------------------------------------------------------------- |
| `WEB-RESTORE-001` | a saved queue comes back paused at its song and position; Play resumes there |
| `WEB-RESTORE-002` | seeking a restored song before Play moves where it resumes                   |
| `WEB-RESTORE-003` | a new queue is saved on the device once its song is heard, not before        |
| `WEB-RESTORE-004` | signed in, a newer queue from another device replaces this one's             |
| `WEB-RESTORE-005` | a queue from the account arriving after something was played changes nothing |
| `WEB-RESTORE-006` | an account queue older than the device's changes nothing                     |
| `WEB-RESTORE-007` | a "Playing from" saved in Hindi comes back with its key and reads in English |
| `WEB-MEDIA-001`   | lock-screen and media-key controls drive the player and show the song        |

## `test/unit/serverWake.test.tsx`

| ID             | Use case                                                                                     |
| :------------- | :------------------------------------------------------------------------------------------- |
| `WEB-WAKE-001` | a slow first request says the server is waking up until it answers                           |
| `WEB-WAKE-002` | a slow request to an awake server says nothing; after a long quiet spell it does again       |
| `WEB-WAKE-003` | a backend request that never answers gives up with a clear error; a caller's abort passes on |
| `WEB-WAKE-004` | the notice shows while the server wakes up and goes away after                               |
| `WEB-WAKE-005` | once the server answered, a stalled request gives up after the shorter limit                 |

## `test/screens/account.test.tsx`

| ID             | Use case                                                                                                                                        |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| `WEB-ACCT-001` | saves a new name to the account                                                                                                                 |
| `WEB-ACCT-002` | changes the password: a wrong one is refused, then this device keeps a fresh session                                                            |
| `WEB-ACCT-003` | deleting needs the password and a confirmation, then carries on as a guest                                                                      |
| `WEB-ACCT-004` | cancelling clear play history does nothing                                                                                                      |
| `WEB-ACCT-005` | confirming clear play history calls DELETE /me/history, clears local plays, drops pending plays, clears AI picks, notifies listeners and toasts |
| `WEB-ACCT-006` | failure when clearing play history reports error and keeps local plays and pending plays                                                        |

## `test/screens/search-card-menu.test.tsx`

| ID                | Use case                                                                                    |
| :---------------- | :------------------------------------------------------------------------------------------ |
| `WEB-COLMENU-001` | album and playlist results have a ⋯ button: Add to queue, Add to playlist…, Save to library |
| `WEB-COLMENU-002` | Add to queue fetches the album songs on demand and enqueues them                            |
| `WEB-COLMENU-003` | Save to library calls the API and flips to Remove from library, and back                    |
| `WEB-COLMENU-004` | Add to playlist… fetches the songs and adds them to the picked playlist                     |
| `WEB-COLMENU-005` | a failed fetch shows a toast and queues nothing                                             |
| `WEB-COLMENU-006` | at phone width the toasts sit above the mini player and bottom tabs                         |
| `WEB-COLMENU-007` | a playlist with several pages queues every song, not just the first page                    |
| `WEB-COLMENU-008` | a song's menu doesn't fetch the saved albums or playlists; an album's does                  |

## `test/unit/i18n.test.ts`

| ID             | Use case                                                                                                 |
| :------------- | :------------------------------------------------------------------------------------------------------- |
| `WEB-I18N-001` | default language is English with html lang="en" when settings.language is null                           |
| `WEB-I18N-002` | updateSettings with language switches i18n.language and html lang attribute                              |
| `WEB-I18N-003` | a key missing from Hindi translations falls back to English text                                         |
| `WEB-I18N-004` | the account copy from loadSettings with language="hi" switches the app                                   |
| `WEB-I18N-005` | sanitizeSettings keeps null and known language code and drops unknown codes                              |
| `WEB-I18N-006` | formatDate and formatRelativeTime output matches Intl formats in the active language                     |
| `WEB-I18N-007` | dates and numbers use the device variant of the app language (en-IN), else the language, with digits 0-9 |

## `test/unit/i18n-errors.test.ts`

| ID                 | Use case                                                                              |
| :----------------- | :------------------------------------------------------------------------------------ |
| `WEB-I18N-ERR-001` | a rate limit says how many minutes to wait, rounded up, or just "later"               |
| `WEB-I18N-ERR-002` | a code the app has no text for keeps the server's message; no code gives the fallback |
| `WEB-I18N-ERR-003` | a server code and an app code read in the app language, with their values filled in   |
| `WEB-I18N-ERR-004` | a request that never got an answer says the server is unreachable                     |
| `WEB-I18N-ERR-005` | the app's own English messages give way to the fallback in other languages            |

## `test/unit/i18n-check-keys.test.ts`

| ID                  | Use case                                                                                                                       |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------- |
| `WEB-I18N-KEYS-001` | the real catalogs pass every check: no missing, extra, empty or unused keys                                                    |
| `WEB-I18N-KEYS-002` | a key a language lacks, a key English does not have, and a missing file are reported                                           |
| `WEB-I18N-KEYS-003` | plural keys need each form the language's rules use (Spanish `_many`), and no others (Hindi `_few`)                            |
| `WEB-I18N-KEYS-004` | an empty or blank value is reported, in English too, since i18next would show the key                                          |
| `WEB-I18N-KEYS-005` | placeholders and `<tag>`s must match English; a plural form may leave out `{{count}}`                                          |
| `WEB-I18N-KEYS-006` | an English key no source uses is reported; literals, template heads, plural bases and `$t()` count as use                      |
| `WEB-I18N-KEYS-007` | the source scan reads strings inside template expressions and skips comments and regular expressions                           |
| `WEB-I18N-KEYS-008` | any language may add a `_zero` form (Hindi "0 गाने", not "0 गाना"); its placeholders are checked like the other forms           |
| `WEB-I18N-LINT-001` | the lint rule reports JSX text, text in JSX expressions and shown props, and passes handlers, classes, symbols and brand names |
| `WEB-I18N-LINT-002` | the landing site and the admin panel, which stay English, are not linted for literal text                                      |

## `test/unit/i18n-pseudo.test.ts`

| ID                    | Use case                                                                                                    |
| :-------------------- | :---------------------------------------------------------------------------------------------------------- |
| `WEB-I18N-PSEUDO-001` | accents every letter, adds about 30% and brackets the text, keeping what i18next reads                      |
| `WEB-I18N-PSEUDO-002` | turning it on shows every namespace in it, plurals too, and turning it off goes back to the chosen language |

## `test/unit/i18n-shell.test.tsx`

| ID                   | Use case                                                                     |
| :------------------- | :--------------------------------------------------------------------------- |
| `WEB-I18N-SHELL-001` | the sidebar nav, library links and connection strip read in the app language |
| `WEB-I18N-SHELL-002` | a playlist's kind is translated, not the raw server value                    |
| `WEB-I18N-SHELL-003` | the top bar and the phone tab bar read in the app language                   |
| `WEB-I18N-SHELL-004` | the offline banner reads in the app language                                 |
| `WEB-I18N-SHELL-005` | changing the language redraws the shell at once                              |
| `WEB-I18N-SHELL-006` | English counts pick one or other from the base key, with grouped digits      |

## `test/unit/i18n-home-search.test.tsx`

| ID                    | Use case                                                                            |
| :-------------------- | :---------------------------------------------------------------------------------- |
| `WEB-I18N-HOME-001`   | a guest home greets, explains guest mode and titles its shelves in the app language |
| `WEB-I18N-SEARCH-001` | our genres read in the app language; a genre only the server knows keeps its name   |
| `WEB-I18N-SEARCH-002` | the results page labels, sub-lines and count read in the app language               |
| `WEB-I18N-SEARCH-003` | English result counts pick one or other from the base key                           |

## `test/unit/i18n-library.test.tsx`

| ID                     | Use case                                                                   |
| :--------------------- | :------------------------------------------------------------------------- |
| `WEB-I18N-LIBRARY-001` | the songs library counts and labels its actions in the app language        |
| `WEB-I18N-LIBRARY-002` | downloading an album: the button and its toast read in the app language    |
| `WEB-I18N-LIBRARY-003` | deleting downloads asks in the app language                                |
| `WEB-I18N-LIBRARY-004` | one song's download control is labelled in the app language                |
| `WEB-I18N-LIBRARY-005` | English library counts pick one or other from the base key                 |
| `WEB-I18N-LIBRARY-006` | the Downloads page says where songs go in the app language, hover text too |

## `test/unit/i18n-player.test.tsx`

| ID                    | Use case                                                    |
| :-------------------- | :---------------------------------------------------------- |
| `WEB-I18N-PLAYER-001` | SpatialPresetCard renders translated preset text and decay  |
| `WEB-I18N-PLAYER-002` | Soundstage readout and aria-valuetext use translated labels |
| `WEB-I18N-PLAYER-003` | Waveform seek slider is labelled from the player bundle     |
| `WEB-I18N-PLAYER-004` | EqualizerBars announces playing and paused states           |
| `WEB-I18N-PLAYER-005` | songs plural resolves one and other in English              |

## `test/unit/i18n-settings.test.tsx`

| ID                      | Use case                                                                                     |
| :---------------------- | :------------------------------------------------------------------------------------------- |
| `WEB-I18N-SETTINGS-001` | Settings screen renders the fake Hindi settings bundle                                       |
| `WEB-I18N-SETTINGS-002` | Sign in screen renders the fake Hindi auth bundle                                            |
| `WEB-I18N-SETTINGS-003` | Reset password screen renders the fake Hindi auth bundle                                     |
| `WEB-I18N-SETTINGS-004` | account gate dialog copy comes from the fake Hindi auth/common bundles                       |
| `WEB-I18N-SETTINGS-005` | picking a language in Settings redraws the app in it at once; names stay in their own script |

## `test/unit/i18n-list.test.tsx`

| ID                  | Use case                                                                 |
| :------------------ | :----------------------------------------------------------------------- |
| `WEB-I18N-LIST-001` | English joins with "and"; British and Indian English skip the last comma |
| `WEB-I18N-LIST-002` | Spanish, Portuguese, Hindi, Bengali and Punjabi use their own "and"      |
| `WEB-I18N-LIST-003` | one name is that name; no names is empty                                 |
| `WEB-I18N-LIST-004` | the You may like line joins its artists in the app language (Spanish)    |

## `test/unit/documentTitle.test.tsx`

| ID           | Use case                                                                |
| :----------- | :---------------------------------------------------------------------- |
| `WEB-P2-017` | the tab title follows the route, translated                             |
| `WEB-P2-018` | while playing on the web, the title names the song                      |
| `WEB-P2-019` | the webmanifest is linked with its theme colour, and sw.js is untouched |

## `test/unit/toasts.test.tsx`

| ID           | Use case                                                               |
| :----------- | :--------------------------------------------------------------------- |
| `WEB-P2-002` | a toast is a polite status message that waits while hovered or focused |

## `test/screens/settings-appearance.test.tsx`

| ID               | Use case                                                                       |
| :--------------- | :----------------------------------------------------------------------------- |
| `WEB-APPEAR-001` | a guest sees the default theme chosen and cannot pick another                  |
| `WEB-APPEAR-002` | a signed-in user picks a theme by click and moves between them with the arrows |
| `WEB-APPEAR-004` | every theme lists in THEME_IDS order with its description as title             |

## `test/unit/theme.test.ts`

| ID              | Use case                                                  |
| :-------------- | :-------------------------------------------------------- |
| `WEB-THEME-001` | every theme id has tokens with the same set of names      |
| `WEB-THEME-002` | an unknown id falls back to the default theme             |
| `WEB-THEME-003` | css variables use the names Tailwind gives the utilities  |
| `WEB-THEME-004` | saved settings keep a known theme and drop an unknown one |

## `test/unit/theme-apply.test.ts`

| ID              | Use case                                                                                           |
| :-------------- | :------------------------------------------------------------------------------------------------- |
| `WEB-THEME-010` | applyTheme('vinyl') sets --color-bg to #f1e6d2, data-theme, colorScheme light and theme-color meta |
| `WEB-THEME-011` | applyTheme('dark') restores the dark defaults                                                      |
| `WEB-THEME-012` | effectiveTheme for a guest (signed out) always returns dark                                        |
| `WEB-THEME-013` | effectiveTheme with an unknown theme id returns dark                                               |
| `WEB-THEME-014` | effectiveTheme signed in with a known id keeps that id                                             |
| `WEB-THEME-015` | styles.css @theme declares every theme token, so each has a utility and a dark default             |

## `test/unit/adaptiveTheme.test.tsx`

| ID              | Use case                                                                            |
| :-------------- | :---------------------------------------------------------------------------------- |
| `WEB-ADAPT-001` | adaptive + coloured cover tints `--color-*` vars and theme-color from the cover hue |
| `WEB-ADAPT-002` | non-adaptive theme gets no adaptive tint and never reads the cover                  |
| `WEB-ADAPT-003` | adaptive with no track keeps the resting adaptive tokens                            |
| `WEB-ADAPT-004` | switching away from adaptive leaves no adaptive colours behind, and back re-tints   |
| `WEB-ADAPT-005` | adaptive + colourless cover keeps resting colours                                   |
| `WEB-ADAPT-006` | applyTheme keeps the non-colour tokens (radius, display font) for every theme       |

## `test/unit/recentQueues.test.ts`

| ID           | Use case                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------- |
| `WEB-RQ-001` | keeps the current song and the next 9; near the end, the songs before fill the gap        |
| `WEB-RQ-002` | a queue no song of which was heard is not kept; a heard one keeps its place and settings  |
| `WEB-RQ-003` | a queue played to its end starts from the first song again                                |
| `WEB-RQ-004` | lists keep their own name; other queues get the search or their main artists at once      |
| `WEB-RQ-005` | a list has one key on every device; online queues have none                               |
| `WEB-RQ-006` | another song of the same list or search carries the queue on; a different one replaces it |
| `WEB-RQ-007` | a list played again updates its entry and moves to the top                                |
| `WEB-RQ-008` | an online queue sharing 8 of 10 songs replaces the older one and keeps its AI name        |
| `WEB-RQ-009` | the 11th queue drops the one played longest ago; an older copy changes nothing            |
| `WEB-RQ-010` | the queue playing now is left out of the earlier ones, by id or by list                   |
| `WEB-RQ-011` | the account list replaces the device one, except what is still waiting or removed here    |
| `WEB-RQ-012` | a removal waits for the account, unless the account never took the queue                  |
| `WEB-RQ-013` | a queue saved again while its upload ran still waits                                      |
| `WEB-RQ-014` | the saved list reads back for its own account only, without damaged entries               |
| `WEB-RQ-015` | the other songs go around the 10 in the list order, and the same song keeps playing       |
| `WEB-RQ-016` | shuffled, the 10 keep their order and the others follow, each once                        |
| `WEB-RQ-017` | a list that is gone changes nothing                                                       |
| `WEB-RQ-018` | only a queue with a list to load from counts more songs than it keeps                     |
| `WEB-RQ-019` | a playlist keeps its own songs, not the ones Autoplay added behind them                   |
| `WEB-RQ-020` | a queue with no list keeps the added songs already reached, and none are marked           |
| `WEB-RQ-021` | a song the user picks is no longer an added one                                           |
| `WEB-RQ-022` | the count shown is the songs of the queue itself, or of its whole list while that loads   |
| `WEB-RQ-023` | a name the app wrote shows in today’s language; the AI’s and a playlist’s stay            |
| `WEB-RQ-024` | a playlist saved from a queue gets a number when the name is taken                        |
| `WEB-RQ-025` | a removal undone puts the queue back in its place, to be sent again                       |
| `WEB-RQ-026` | only what the account has not been told outlasts signing out                              |
| `WEB-RQ-027` | the account copy of the player keeps the list’s count                                     |
| `WEB-RQ-028` | a song removed while the list loaded does not come back                                   |

## `test/unit/recentQueuesSync.test.ts`

| ID               | Use case                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `WEB-RQSYNC-001` | removals go first, then waiting queues oldest first; sent ones no longer wait               |
| `WEB-RQSYNC-002` | offline nothing is sent; back online it is                                                  |
| `WEB-RQSYNC-003` | a server error is tried again; a queue the server refuses stays on the device               |
| `WEB-RQSYNC-004` | refresh takes over the account list, with its AI names and without queues removed elsewhere |
| `WEB-RQSYNC-005` | a list read while a queue was being sent is read again, so the queue is not lost            |
| `WEB-RQSYNC-006` | answers that arrive after another account signed in are dropped                             |
| `WEB-RQSYNC-007` | a queue removed while it was being sent is removed from the account too                     |

## `test/app/recent-queues.test.tsx`

| ID              | Use case                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------- |
| `WEB-RQAPP-001` | a queue that was heard is kept when another list starts, on the device and in the account |
| `WEB-RQAPP-002` | a queue nobody listened to, and a guest queue, are not kept                               |
| `WEB-RQAPP-003` | a recent queue plays from its song and second, and the replaced one takes its place       |
| `WEB-RQAPP-004` | a playlist starts with its 10 songs and gets the others when they load                    |
| `WEB-RQAPP-005` | a deleted playlist still plays its 10 songs                                               |
| `WEB-RQAPP-006` | another song of the same list keeps one queue; Undo brings the old queue back once        |
| `WEB-RQAPP-007` | a removed queue is gone from the device and the account                                   |
| `WEB-RQAPP-008` | signing out deletes the device copy; the list comes back only for the same account        |
| `WEB-RQAPP-009` | a queue is kept at its second when the shown or the engine position is briefly 0          |
| `WEB-RQAPP-010` | a reopened queue left again before its song has loaded keeps its second                   |
| `WEB-RQAPP-011` | a reopened queue whose song cannot play keeps its second                                  |
| `WEB-RQAPP-012` | with no internet, a recent queue with nothing on this device does not replace the song    |
| `WEB-RQAPP-013` | Undo brings a removed queue back, in the account too                                      |
| `WEB-RQAPP-014` | a queue not sent before signing out waits for the same account, and no other sees it      |
| `WEB-RQAPP-015` | what a guest or another account was playing does not become this account’s queue          |
| `WEB-RQAPP-016` | a reopened playlist left before its songs loaded keeps its count                          |
| `WEB-RQAPP-017` | the songs Autoplay adds are not kept with an album                                        |
| `WEB-RQAPP-018` | while music plays on, the account gets the position once a minute                         |

## `test/components/recent-queues.test.tsx`

| ID              | Use case                                                                               |
| --------------- | -------------------------------------------------------------------------------------- |
| `WEB-RQUI-001`  | the clock button opens the list in the panel, and Back returns to the queue            |
| `WEB-RQUI-002`  | a guest is asked to sign in instead                                                    |
| `WEB-RQUI-003`  | shows the queue playing now, then the earlier ones without it                          |
| `WEB-RQUI-004`  | a click plays the queue and goes back to the panel                                     |
| `WEB-RQUI-005`  | offline says how many songs are on the device; a queue with none cannot be played      |
| `WEB-RQUI-006`  | Remove takes a queue out; the menu closes with Escape or a click outside               |
| `WEB-RQUI-007`  | an online queue can be saved as a playlist under its name; a playlist cannot           |
| `WEB-RQUI-008`  | while a name is still coming, the list asks again every 15 seconds, four times at most |
| `WEB-RQUI-009`  | the row menu is not inside the scrolling list, and stays within the window             |
| `WEB-RQUI-010`  | "minutes ago" moves on while the list is open                                          |
| `WEB-RQUI-011`  | songs that are files of another device count as not playable here                      |
| `WEB-RQUI-012`  | saving a queue again numbers the playlist; one that got no songs is deleted            |
| `WEB-RQLIB-001` | the sidebar has Recent Queues in its Library section                                   |
| `WEB-RQLIB-002` | the page lists the queues without the song tools, and playing one stays there          |
| `WEB-RQLIB-003` | a guest is asked to sign in, offline too                                               |

## `test/unit/queueList.test.ts`

| ID               | Use case                                                                       |
| ---------------- | ------------------------------------------------------------------------------ |
| `WEB-RQLIST-001` | a playlist, album, artist or library list can be loaded again; a search cannot |
| `WEB-RQLIST-002` | reads every page of an album, and the user’s own playlist                      |
| `WEB-RQLIST-003` | the device’s own songs and albums are read from the device                     |
| `WEB-RQLIST-004` | the queue saved on the device and in the account keeps its Recent queues entry |
| `WEB-RQLIST-005` | an artist queue loads the artist’s top songs again                             |
