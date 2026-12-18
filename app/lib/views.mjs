// Vues publiques des objets de l'espace étudiant, partagées par les routes du dashboard et les outils.
import { quote } from './models.mjs';

export function publicView(item, full = false) {
  const view = {
    id: item.id, url: item.url, status: item.status, autoSubmit: Boolean(item.autoSubmit), offre: item.offre, createdAt: item.createdAt, updatedAt: item.updatedAt,
    action: item.action, result: item.result, submitAttempted: item.submitAttempted,
    cv: item.cv ? { cvId: item.cv.cvId, nom: item.cv.nom, verdict: item.cv.verdict, fige: item.cv.fige, choix: item.cv.choix, depose: item.cv.depose, generation: item.cv.generation, erreurGeneration: item.cv.erreurGeneration, proposition: item.cv.proposition } : null,
    machineReveil: item.machineReveil || null,
    creditBudgetReached: Boolean(item.creditBudgetReached),
    creditReserved: Boolean(item.creditNavigationKey),
    pauseReason: item.pauseReason || null,
    navigationResumePrice: item.modelChoiceBrowser ? quote('browser', item.modelChoiceBrowser) : 190,
    navigationExtraPrice: item.modelChoiceBrowser ? Math.ceil(100 * quote('browser', item.modelChoiceBrowser) / 190) : 100,
  };
  if (full) Object.assign(view, { events: item.events, report: item.report, reportHash: item.reportHash, captures: item.captures, approval: item.approval });
  return view;
}

export function cvView(cv) {
  return { id: cv.id, nom: cv.nom, origine: cv.origine, ajouteLe: cv.ajouteLe, taille: cv.taille, fiche: cv.fiche ? { ...cv.fiche, identite: undefined } : null, ficheValidee: cv.ficheValidee, diagnostic: cv.diagnostic || null, avecPhoto: Boolean(cv.avecPhoto) };
}
