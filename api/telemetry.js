// Retired clients must not mix simulated telemetry into an athlete's record.
export default function telemetry(req,res) {
  res.setHeader("Cache-Control","no-store");
  res.status(410).json({error:"Reopen David to use recorded workout sensors."});
}
