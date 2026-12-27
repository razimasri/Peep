// One private Hosted publication. No SQL, database paths or transaction
// controls come from the patch. SQLite owns the locks, journal and fsync.
#include "sqlite3.h"
#include <endian.h>
#include <fcntl.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

static sqlite3 *db;
static sqlite3_stmt *put;
static const char *path;

// Best-effort diagnosis only, after SQLite has released its own locks. Ask
// Linux about a conflicting lock on SQLite's locking bytes without taking
// one. A short-lived holder can already have left by the time we look.
static void report_blocker(void) {
  int fd = open(path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
  struct flock lock = { .l_type = F_WRLCK, .l_whence = SEEK_SET,
                        .l_start = 0x40000000, .l_len = 512 };
  if (fd >= 0 && fcntl(fd, F_GETLK, &lock) == 0 && lock.l_type != F_UNLCK) {
    fprintf(stderr, "; observed %s lock pid=%jd", lock.l_type == F_RDLCK ? "read" : "write", (intmax_t)lock.l_pid);
    // /proc/PID/comm can be just "MainThread". Log only the executable's
    // basename, never arguments or document paths.
    char proc[64], executable[4096];
    snprintf(proc, sizeof proc, "/proc/%jd/exe", (intmax_t)lock.l_pid);
    ssize_t length = readlink(proc, executable, sizeof executable);
    if (length > 0 && (size_t)length < sizeof executable) {
      executable[length] = 0;
      char *name = strrchr(executable, '/');
      if (name) {
        name++;
        for (char *p = name; *p; p++) if (*p < ' ' || *p > '~') *p = '?';
        fprintf(stderr, " (%.64s)", name);
      }
    }
  } else {
    fprintf(stderr, "; no holder observed");
  }
  if (fd >= 0) close(fd);
}

static void stop(int status, const char *message) {
  fprintf(stderr, "%s", message);
  sqlite3_finalize(put);
  if (db) {
    if (!sqlite3_get_autocommit(db)) sqlite3_exec(db, "ROLLBACK", NULL, NULL, NULL);
    sqlite3_close(db);
  }
  if (status == 4) report_blocker();
  fputc('\n', stderr);
  exit(status);
}

// Exit 4: another process still held a lock when the wait ended. Nothing was
// written, and the same patch may be sent again. Exit 2 means the file changed.
static void sql(const char *statement) {
  const int result = sqlite3_exec(db, statement, NULL, NULL, NULL) & 0xff;
  if (result != SQLITE_OK)
    stop(result == SQLITE_BUSY || result == SQLITE_LOCKED ? 4 : 1, sqlite3_errmsg(db));
}

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000.0 + t.tv_nsec / 1000000.0;
}

// Compare the same nanosecond version used by server.mjs, under SQLite's
// exclusive lock. Do not open/close another descriptor: that drops POSIX locks.
static uint64_t check_file(const char *expected) {
  struct stat s;
  int moved = 0;
  char version[160];
  if (lstat(path, &s) || !S_ISREG(s.st_mode) || s.st_nlink != 1 ||
      sqlite3_file_control(db, "main", SQLITE_FCNTL_HAS_MOVED, &moved) != SQLITE_OK || moved)
    stop(2, "Library file replaced or linked");
  snprintf(version, sizeof version, "%ju:%ju:%jd:%jd%09ld:%jd%09ld",
    (uintmax_t)s.st_dev, (uintmax_t)s.st_ino, (intmax_t)s.st_size,
    (intmax_t)s.st_mtim.tv_sec, s.st_mtim.tv_nsec, (intmax_t)s.st_ctim.tv_sec, s.st_ctim.tv_nsec);
  if (strcmp(version, expected)) stop(2, "Library changed before commit");
  return s.st_size;
}

static void read_exact(void *dst, size_t n) {
  if (fread(dst, 1, n, stdin) != n) stop(3, "Incomplete SQLite patch");
}
static uint32_t u32(const unsigned char *p) {
  uint32_t v;
  memcpy(&v, p, sizeof v);
  return be32toh(v);
}
static uint64_t read_size(void) {
  uint64_t v;
  read_exact(&v, sizeof v);
  return be64toh(v);
}
static uint32_t read_count(void) {
  uint32_t v;
  read_exact(&v, sizeof v);
  return be32toh(v);
}

static void write_page(uint64_t page, const unsigned char *data, int length) {
  if (sqlite3_bind_int64(put, 1, page) != SQLITE_OK ||
      sqlite3_bind_blob(put, 2, data, length, SQLITE_STATIC) != SQLITE_OK ||
      sqlite3_step(put) != SQLITE_DONE || sqlite3_reset(put) != SQLITE_OK ||
      sqlite3_clear_bindings(put) != SQLITE_OK) {
    fprintf(stderr, "Cannot stage SQLite page %" PRIu64 ": ", page);
    stop(1, sqlite3_errmsg(db));
  }
}

int main(int argc, char **argv) {
  if (argc != 3) return 1;
  path = argv[1];
  if (sqlite3_open_v2(path, &db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW, NULL) != SQLITE_OK)
    stop(1, "Cannot open the library for writing");
  // Wait out a short read by another program. server.mjs holds its gate
  // meanwhile, so a longer wait belongs to the importer, between attempts;
  // recovery runs before reads, which should not wait long.
  sqlite3_busy_timeout(db, strcmp(argv[2], "recover") ? 3000 : 1000);
  sql("PRAGMA trusted_schema=OFF; PRAGMA synchronous=EXTRA; PRAGMA cache_spill=OFF;");
  if (!strcmp(argv[2], "recover")) {
    // Taking a read lock lets SQLite recover a hot rollback journal. Never
    // remove a sidecar ourselves or change the database's journal mode.
    sql("SELECT count(*) FROM sqlite_schema");
    return sqlite3_close(db) != SQLITE_OK;
  }
  const double started = now();
  sql("BEGIN EXCLUSIVE");
  uint64_t original = check_file(argv[2]);
  sqlite3_stmt *header = NULL;
  if (sqlite3_prepare_v2(db, "SELECT data FROM sqlite_dbpage WHERE pgno=1", -1, &header, NULL) != SQLITE_OK ||
      sqlite3_step(header) != SQLITE_ROW || sqlite3_column_bytes(header, 0) < 512)
    stop(1, "Cannot read SQLite page one");
  int bytes = sqlite3_column_bytes(header, 0);
  unsigned char first[100], page[65536], headerPage[65536];
  memcpy(first, sqlite3_column_blob(header, 0), sizeof first);
  sqlite3_finalize(header);
  if ((size_t)bytes > sizeof page || original % bytes || first[18] != 1 || first[19] != 1)
    stop(3, "Expected a rollback-journal SQLite database");
  const uint64_t size = read_size();
  const uint32_t ranges = read_count();
  if (!size || size % bytes || size / bytes > 0xfffffffe || !ranges || ranges > size / bytes)
    stop(3, "Invalid SQLite patch size");
  if (sqlite3_prepare_v2(db, "INSERT INTO sqlite_dbpage(pgno,data) VALUES(?1,?2)", -1, &put, NULL) != SQLITE_OK)
    stop(1, sqlite3_errmsg(db));

  // Ordered, whole pages only. An extension must supply every new page
  // except SQLite's reserved locking page at the 1 GiB boundary.
  uint64_t end = 0, covered = original;
  const uint64_t lock = 0x40000000;
  for (uint32_t i = 0; i < ranges; i++) {
    uint64_t offset = read_size();
    uint32_t length = read_count();
    if ((!i && offset) || offset < end || offset % bytes || !length || length % bytes ||
        offset > size || length > size - offset) stop(3, "Invalid SQLite page range");
    end = offset + length;
    for (; offset < end; offset += bytes) {
      if (covered == lock) covered += bytes;
      if (offset == lock || offset > covered) stop(3, "Missing or reserved SQLite page");
      read_exact(page, bytes);
      if (!offset) {
        const uint32_t next = u32(first + 24) + 1;
        if (memcmp(first, page, 24) || u32(page + 28) != size / bytes ||
            u32(page + 24) != next || u32(page + 92) != next || u32(page + 96) != SQLITE_VERSION_NUMBER)
          stop(3, "Incompatible SQLite header or change counter");
        // Install the schema cookie only after its b-trees are complete.
        memcpy(headerPage, page, bytes);
      } else {
        write_page(offset / bytes + 1, page, bytes);
      }
      if (offset >= covered) covered = offset + bytes;
    }
  }
  if (covered < size || fgetc(stdin) != EOF || ferror(stdin)) stop(3, "Incomplete or trailing SQLite patch");
  write_page(1, headerPage, bytes);
  if (size < original) write_page(size / bytes + 1, NULL, 0);
  sqlite3_finalize(put);
  put = NULL;
  // No dirty pages have spilled. A failed check rolls everything back.
  check_file(argv[2]);
  const double committing = now();
  sql("COMMIT");
  printf("pages;dur=%.0f, commit;dur=%.0f\n", committing - started, now() - committing);
  return sqlite3_close(db) != SQLITE_OK;
}
