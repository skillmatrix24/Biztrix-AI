'use server';

/**
 * Browser-callable AI actions. The flows in src/ai/flows are server-only; every call from a page
 * comes through here so it is signed in, paid for (module unlocked) and rate limited.
 */

import { requireAiAccess } from '@/lib/server/ai-guard';
import { advisorChat, type AdvisorChatInput } from '@/ai/flows/advisor-chat-flow';
import { generatePricingSuggestions, type GeneratePricingSuggestionsInput } from '@/ai/flows/generate-pricing-suggestions';
import { analyzeLoyalty, type LoyaltyIntelligenceInput } from '@/ai/flows/loyalty-intelligence-flow';
import { getMorningBrief, type MorningBriefInput } from '@/ai/flows/morning-brief-flow';
import { optimizeStockReorder, type OptimizeStockReorderInput } from '@/ai/flows/optimize-stock-reorder';
import { scanBill, type ScanBillInput } from '@/ai/flows/scan-bill-flow';
import { solarIntelligence, type SolarIntelligenceInput } from '@/ai/flows/solar-intelligence-flow';
import { suggestAutomationSequence, type SequenceTemplateInput } from '@/ai/flows/suggest-automation-sequence';
import { suggestAutomationTemplate, type AutomationTemplateInput } from '@/ai/flows/suggest-automation-template';
import { suggestCampaign, type CampaignSuggestionInput } from '@/ai/flows/suggest-loyalty-campaign-flow';
import { suggestProductMeta, type SuggestProductMetaInput } from '@/ai/flows/suggest-product-meta';
import { suggestProjectTasks, type SuggestTasksInput } from '@/ai/flows/suggest-project-tasks';
import { suggestTaskSteps, type SuggestStepsInput } from '@/ai/flows/suggest-task-steps';
import { suggestUpsellModules, type UpsellInput } from '@/ai/flows/suggest-upsell-modules';

const INTELLIGENCE = { suiteId: 'suite_intelligence', addonId: 'feat_intelligence' };
const TASKS = { suiteId: 'suite_backoffice', addonId: 'feat_tasks' };
const PROJECTS = { suiteId: 'suite_backoffice', addonId: 'feat_projects' };
const SCAN = { suiteId: 'suite_intelligence', addonId: 'feat_scan' };
const SOLAR = { suiteId: 'suite_solar' };
const LOYALTY = { suiteId: 'suite_loyalty' };
const WHATSAPP = { suiteId: 'suite_growth', addonId: 'feat_whatsapp' };
const CAMPAIGNS = { suiteId: 'suite_growth', addonId: 'feat_meta' };

export async function advisorChatAction(idToken: string, input: AdvisorChatInput) {
  await requireAiAccess(idToken, [INTELLIGENCE, TASKS]);
  return advisorChat(input);
}

export async function generatePricingSuggestionsAction(idToken: string, input: GeneratePricingSuggestionsInput) {
  await requireAiAccess(idToken, [INTELLIGENCE]);
  return generatePricingSuggestions(input);
}

export async function optimizeStockReorderAction(idToken: string, input: OptimizeStockReorderInput) {
  await requireAiAccess(idToken, [INTELLIGENCE]);
  return optimizeStockReorder(input);
}

export async function scanBillAction(idToken: string, input: ScanBillInput) {
  await requireAiAccess(idToken, [SCAN]);
  return scanBill(input);
}

// Project expense slips: Projects users may scan too, not only AI Bill Scanner buyers.
export async function scanProjectSlipAction(idToken: string, input: ScanBillInput) {
  await requireAiAccess(idToken, [PROJECTS, SCAN]);
  return scanBill(input);
}

export async function solarIntelligenceAction(idToken: string, input: SolarIntelligenceInput) {
  await requireAiAccess(idToken, [SOLAR]);
  return solarIntelligence(input);
}

export async function suggestAutomationSequenceAction(idToken: string, input: SequenceTemplateInput) {
  await requireAiAccess(idToken, [LOYALTY]);
  return suggestAutomationSequence(input);
}

export async function suggestAutomationTemplateAction(idToken: string, input: AutomationTemplateInput) {
  await requireAiAccess(idToken, [WHATSAPP]);
  return suggestAutomationTemplate(input);
}

export async function suggestCampaignAction(idToken: string, input: CampaignSuggestionInput) {
  await requireAiAccess(idToken, [CAMPAIGNS, LOYALTY]);
  return suggestCampaign(input);
}

export async function suggestProjectTasksAction(idToken: string, input: SuggestTasksInput) {
  await requireAiAccess(idToken, [PROJECTS]);
  return suggestProjectTasks(input);
}

export async function suggestTaskStepsAction(idToken: string, input: SuggestStepsInput) {
  await requireAiAccess(idToken, [TASKS]);
  return suggestTaskSteps(input);
}

// Core pages (dashboard, customers, inventory): any signed-in business member, still rate limited.
export async function getMorningBriefAction(idToken: string, input: MorningBriefInput) {
  await requireAiAccess(idToken, []);
  return getMorningBrief(input);
}

export async function analyzeLoyaltyAction(idToken: string, input: LoyaltyIntelligenceInput) {
  await requireAiAccess(idToken, []);
  return analyzeLoyalty(input);
}

export async function suggestProductMetaAction(idToken: string, input: SuggestProductMetaInput) {
  await requireAiAccess(idToken, []);
  return suggestProductMeta(input);
}

export async function suggestUpsellModulesAction(idToken: string, input: UpsellInput) {
  await requireAiAccess(idToken, [], { ownerOnly: true });
  return suggestUpsellModules(input);
}
