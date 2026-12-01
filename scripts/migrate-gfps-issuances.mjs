import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import ActivityLog from "../models/activity_log.js";
import GFPS from "../models/gfps.js";
import OrgIssuance from "../models/orgIssuance.js";

/**
 * Moves each year's embedded GFPS issuance into an OrgIssuance row, so a year
 * can hold several memos, each with its own committee.
 *
 * Before: one GFPS document per academic year, with the memo embedded in it
 * (`GFPS.issuance`) and a unique index on `academic_year` alone.
 * After: each memo is an OrgIssuance row (scope "gfps") and the committee
 * points at it (`GFPS.issuance_ref`); the unique index is on
 * (academic_year, issuance_ref).
 *
 * Steps, in order:
 *   1. For every GFPS document whose embedded issuance holds a number, a date,
 *      an effectivity or a file, and that has no `issuance_ref` yet, create an
 *      OrgIssuance row with the same fields (the file key is kept as is, so the
 *      stored file does not move) and set `issuance_ref` to it. A document with
 *      an empty issuance keeps `issuance_ref: null`: its year has no memo yet.
 *   2. Drop the old unique index `academic_year_1` and create
 *      `academic_year_issuance_unique`. Until the old index is gone, saving a
 *      second memo's committee fails with E11000, so DEPLOY THE CODE ONLY
 *      AFTER THIS STEP HAS RUN.
 *   3. Only with --unset-embedded: remove the embedded `issuance` from
 *      documents whose memo has been moved (or that never held one). Run this
 *      as a separate, later pass once the new pages are confirmed working.
 *
 * Usage:
 *   node scripts/migrate-gfps-issuances.mjs                    # dry run: report only
 *   node scripts/migrate-gfps-issuances.mjs --apply            # steps 1-2 (backs up first)
 *   node scripts/migrate-gfps-issuances.mjs --apply --unset-embedded   # step 3
 *
 * Safe to re-run: documents that already have `issuance_ref` are skipped, and
 * the index step only acts when the old index is still there.
 *
 * `--apply` writes a JSON backup of every GFPS document to
 * `.tmp-gfps-issuance-migration-<timestamp>.json` BEFORE changing anything.
 */

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const unsetEmbedded = argv.includes("--unset-embedded");

const OLD_INDEX = "academic_year_1";
const NEW_INDEX = "academic_year_issuance_unique";

const hasIssuance = (iss) =>
  Boolean(
    iss &&
      (String(iss.number || "").trim() ||
        iss.date ||
        iss.effectivity ||
        iss.file?.key),
  );

const fmt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const coll = mongoose.connection.db.collection(GFPS.collection.name);

  /* Raw reads: the embedded `issuance` and a possibly-missing `issuance_ref`
     are read exactly as stored, without schema defaults filling them in. */
  const docs = await coll.find({}).toArray();
  const indexes = await coll.indexes();
  const oldIndex = indexes.find((i) => i.name === OLD_INDEX);
  const newIndex = indexes.find((i) => i.name === NEW_INDEX);

  const toMove = docs.filter(
    (d) => d.academic_year && !d.issuance_ref && hasIssuance(d.issuance),
  );
  const untagged = docs.filter((d) => !d.academic_year);
  const embeddedLeft = docs.filter(
    (d) => d.issuance !== undefined && (d.issuance_ref || !hasIssuance(d.issuance)),
  );

  console.log(
    `GFPS issuance migration — ${apply ? "APPLY" : "DRY RUN"}${unsetEmbedded ? " (unset embedded)" : ""}`,
  );
  console.log(`GFPS documents: ${docs.length}`);
  console.log(`Already linked to a memo: ${docs.filter((d) => d.issuance_ref).length}`);
  console.log(`Embedded issuances to move: ${toMove.length}`);
  if (untagged.length) {
    console.log(
      `Untagged documents (no academic_year), skipped: ${untagged.length}. Assign them to a year on the GFPS page first.`,
    );
  }
  toMove.forEach((d) =>
    console.log(
      `  ${d.academic_year}  ${String(d.issuance.number || "(no number)").padEnd(32)} dated ${fmt(d.issuance.date)}  effective ${fmt(d.issuance.effectivity)}  file ${d.issuance.file?.key ? "yes" : "no"}`,
    ),
  );
  console.log(
    `Old unique index ${OLD_INDEX}: ${oldIndex ? "present, will be dropped" : "already gone"}`,
  );
  console.log(
    `New index ${NEW_INDEX}: ${newIndex ? "present" : "missing, will be created"}`,
  );
  if (unsetEmbedded) {
    console.log(`Embedded issuance fields to remove: ${embeddedLeft.length}`);
  }

  if (!apply) {
    console.log("\nDry run: nothing written. Re-run with --apply.");
    return;
  }

  /* Back up and flush BEFORE modifying anything, so the change is reversible. */
  const backupPath = path.resolve(
    process.cwd(),
    `.tmp-gfps-issuance-migration-${Date.now()}.json`,
  );
  fs.writeFileSync(
    backupPath,
    JSON.stringify({ gfps: docs, indexes }, null, 2),
    "utf8",
  );
  console.log(`\nBackup written: ${backupPath}`);

  let moved = 0;
  if (!unsetEmbedded) {
    for (const d of toMove) {
      const iss = d.issuance;
      const memo = await OrgIssuance.create({
        scope: "gfps",
        academic_year: d.academic_year,
        number: String(iss.number || "").trim(),
        subject: "Constitutes the GFPS",
        date: iss.date || null,
        effectivity: iss.effectivity || null,
        file: { key: iss.file?.key || null, name: iss.file?.name || "" },
        created_by: null,
      });
      const result = await coll.updateOne(
        // `null` matches a missing field too.
        { _id: d._id, issuance_ref: null },
        { $set: { issuance_ref: memo._id } },
      );
      if (result.modifiedCount !== 1) {
        /* Someone linked it in the meantime: withdraw the duplicate memo. */
        await OrgIssuance.deleteOne({ _id: memo._id });
        console.log(`  ${d.academic_year}: already linked, skipped`);
        continue;
      }
      moved += 1;
      console.log(`  ${d.academic_year}: moved to memo ${memo._id}`);
    }

    if (oldIndex) {
      await coll.dropIndex(OLD_INDEX);
      console.log(`Dropped index ${OLD_INDEX}`);
    }
    if (!newIndex) {
      await coll.createIndex(
        { academic_year: 1, issuance_ref: 1 },
        { unique: true, name: NEW_INDEX },
      );
      console.log(`Created index ${NEW_INDEX}`);
    }
  }

  let unset = 0;
  if (unsetEmbedded) {
    for (const d of embeddedLeft) {
      const result = await coll.updateOne({ _id: d._id }, { $unset: { issuance: "" } });
      unset += result.modifiedCount ?? 0;
    }
    console.log(`Removed the embedded issuance from ${unset} document(s).`);
  }

  /* `user_id` is null because a script has no session; the actor is named by
     the action and the user-agent instead (same as seed-gfps-from-memo). */
  await ActivityLog.create({
    user_id: null,
    action: unsetEmbedded ? "GFPS_ISSUANCE_UNSET_EMBEDDED" : "GFPS_ISSUANCE_MIGRATE",
    description: unsetEmbedded
      ? `Removed the embedded GFPS issuance from ${unset} document(s)`
      : `Moved ${moved} GFPS issuance(s) into memos`,
    severity: "info",
    resource_type: "gfps",
    ip_address: "script",
    user_agent: "scripts/migrate-gfps-issuances.mjs",
    metadata: {
      moved,
      unset,
      dropped_old_index: Boolean(oldIndex) && !unsetEmbedded,
      backup: path.basename(backupPath),
    },
  });

  /* Verify against the collection rather than trusting the counts. */
  const after = await coll.find({}).toArray();
  const stillToMove = after.filter(
    (d) => d.academic_year && !d.issuance_ref && hasIssuance(d.issuance),
  );
  const afterIndexes = (await coll.indexes()).map((i) => i.name);
  const ok =
    !stillToMove.length &&
    !afterIndexes.includes(OLD_INDEX) &&
    afterIndexes.includes(NEW_INDEX);
  console.log(
    ok
      ? "\nVerified: every issuance is a memo and the indexes are in place."
      : `\nNOT complete: ${stillToMove.length} issuance(s) left to move; indexes: ${afterIndexes.join(", ")}`,
  );
  if (!ok) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
