// What CAMP's server does once a day (lib/jobs/daily.ts), done here when an
// admin or HR opens CAMP Lite: there is no server. Every step is idempotent,
// and localdb folds duplicates (two people running it at once) together.
import {
  autoProjectFinishCheck,
  ensureVokasiEndedDemands,
  generatePkwtReviews,
  pruneStaleVokasiDemands,
  repairMissingPlanDemands,
  syncProjectSeatDemands,
} from "@/lib/engine/actions";
import {
  columnDecisionStore,
  demandStore,
  handoverStore,
  kaizenPlanStore,
  pkwtReviewStore,
  projectStore,
  rejectionStore,
  taktStore,
  utilPoolStore,
  valueMappingStore,
  vokasiStore,
  zparStore,
} from "@/lib/repo";
import { settleWrites } from "@/lib/storage";
import { flush } from "./localdb";

export const allStores = [
  zparStore,
  vokasiStore,
  pkwtReviewStore,
  demandStore,
  projectStore,
  taktStore,
  utilPoolStore,
  handoverStore,
  columnDecisionStore,
  valueMappingStore,
  kaizenPlanStore,
  rejectionStore,
];

/** Fills every store from the (just loaded) tables. */
export async function loadStores(): Promise<void> {
  await Promise.all(allStores.map((s) => s.load()));
}

/** After a reload from the folder: every store reads the tables again. */
export function refetchStores(): void {
  for (const s of allStores) s.refetch();
}

export async function runDailyChecks(): Promise<void> {
  try {
    await generatePkwtReviews();
    pruneStaleVokasiDemands();
    await ensureVokasiEndedDemands();
    await repairMissingPlanDemands();
    autoProjectFinishCheck();
    syncProjectSeatDemands();
    await settleWrites();
    await flush();
  } catch (err) {
    console.error("daily checks failed:", err);
  }
}
