const raw = process.env.NEEDS;
if (!raw) {
  console.error("NEEDS is missing");
  process.exit(1);
}

let needs;
try {
  needs = JSON.parse(raw);
} catch {
  console.error("NEEDS is not JSON");
  process.exit(1);
}

const jobs = needs && typeof needs === "object" ? Object.entries(needs) : [];
if (jobs.length === 0) {
  console.error("NEEDS has no jobs");
  process.exit(1);
}

let failed = false;
for (const [name, info] of jobs) {
  const result = info && typeof info === "object" ? info.result : undefined;
  console.log(`${name}: ${result}`);
  if (result !== "success") failed = true;
}
process.exit(failed ? 1 : 0);
