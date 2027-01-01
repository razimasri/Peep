# The daily backup, when the library is large

A plan for finding 11 of the [growth register](growth.md#11-the-daily-backup-copies-and-checks-everything).
Written 1 January 2027. Nothing here is built. It proposed to wait; since 2 January it is
step 5 of [the plan](growth.md#order-of-work), to be built without waiting for 100 GB.

## Today

Each day Hosted copies the whole database from the hard disk to the backup SSD while imports
go on, then checks the copy. Each backup is an ordinary library file that Peep can open.

| | Today (41 GB) | At 10 times (410 GB) |
| --- | --- | --- |
| Copy, which slows saves | 11 minutes (measured) | about 2 hours |
| Check, on the SSD only | 6 minutes (measured) | about 1 hour |
| Three kept, and a fourth while it is made | 165 GB | 1,640 GB: does not fit beside the originals |

With three kept, the drive is enough to a library of about 250 GB, six times today's. This assumes that
the originals grow as fast as the database and that other files on the drive stay as they are.

**Little changes from day to day.** Between seven successive backups, 2 to 6 % of the earlier file had
changed: 0.4 to 2.4 GB (a sample of one part in 60). The rest of a day's difference is new, at the end of the file.

## The design

1. **Remember what each save writes.** The server already learns this from every save, for a copy that
   is being made (`wrote` in `tools/hosted/snapshot.mjs`). It would keep the places, not the contents, in a small file,
   with the version of the library before and after.
2. **Two whole copies, taken in turn.** Each day the older one is brought up to date: only what changed
   since it was made is read from the hard disk. The newer one is not touched until the other has
   passed its check, so a whole, good copy exists at every moment, also if the computer stops halfway.
3. **Earlier days as small packs.** Before a part of a copy is overwritten, what was there goes into
   a pack. Restoring an earlier day takes a whole copy and puts its packs back.
4. **When in doubt, copy everything.** If another program wrote to the library, or the record has a gap, the versions do not
   meet and that day's backup is a full one, as now. One full copy a month in any case, so that
   an error in the record or a failing drive cannot stay hidden.
5. **The check stays daily** until it takes more than half an hour (some 200 GB). Then it is weekly, and on other
   days only the parts just written are read back and compared.

| At 10 times | Now | With this |
| --- | --- | --- |
| Read from the hard disk each day | 410 GB, 2 hours | 2 to 10 GB, some 5 to 15 minutes (estimate) |
| Space for three days | 1,640 GB | 820 GB and the packs, some 10 GB a day (estimate) |
| Restoring the newest or the day before | copy the file | the same |
| Restoring an earlier day | copy the file | copy the file, then put its packs back |

## Why not now

Changed parts lie scattered, and a hard disk reads scattered parts slowly. Today they would take some
5 minutes instead of 11 (estimate), for a more complicated backup. What changes follows how much is
imported and read again, not how large the library is, so the gain comes with size.

**Build it when the library reaches 100 GB**, or sooner if a backup takes more than half an hour. Until
then, keep three.

## What was considered and left out

- **Only fewer copies.** Saves space, not time. It is the first step, and enough for now.
- **Store each save on the SSD as it happens.** No reading at all, and a backup that is never a day old. But every save would
  then depend on a second drive, and the work would grow with the number of saves.
- **A file system that shares unchanged parts.** Would do most of this by itself, but the backup drive would have to be
  erased and formatted again.

## What no version of this covers

The backups are in the same computer as the library. Theft, fire or a power fault could take both. A
weekly copy on another machine, such as the NAS, would protect against that, and matters more than speed.

## How it would be checked

On private copies, never on the live library: a copy brought up to date equals a full copy, byte for byte,
after thousands of saves; an earlier day restored from packs equals the backup made on that day; and
a stop at each stage leaves one whole copy that passes its check.
