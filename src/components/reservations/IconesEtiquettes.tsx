import {
  Ban, Baby, Bean, Beef, Briefcase, Building2, Bus, Cake, ChefHat, Church, Clock, Crown, Dog, Droplet, Droplets, Egg, Fish, Flower, FlaskConical, Frown, Gem, Heart, Hourglass, KeyRound, Leaf, LeafyGreen, MailX, Map as Carte,
  MessageSquareWarning, Milk, Newspaper, Nut, PartyPopper, PiggyBank, Presentation, RefreshCcwDot, Shell, Shrimp, Shield, Siren, Smile, Snail, Sprout, Star, Stethoscope, Store, Syringe, Tag, ThumbsDown, Trophy, UserX, Users, Vegan, Volume2, Wheat, WineOff, Zap,
  type LucideIcon,
} from "lucide-react";
import { cleEtiquette } from "@/lib/reservationsEtiquettes";

/**
 * Le dessin d'une étiquette (25/12/2026, demande de Paul d'après Zenchef), choisi d'après son nom : l'équipe n'a rien à
 * régler, et une étiquette renommée ou créée garde un dessin. Le premier mot reconnu l'emporte ; sinon, une étiquette simple.
 * Les mots sont écrits comme cleEtiquette les rend : sans majuscule ni accent, « œ » en « oe ».
 */
const DESSINS: readonly (readonly [string, LucideIcon])[] = [
  // Avertissements
  ["liste noire", Ban], ["no-show", UserX], ["no show", UserX], ["ne pas accepter", Ban], ["ne pas renouveler", RefreshCcwDot], ["e-mail", MailX],
  // Allergies et restrictions : les quatorze allergènes, puis les régimes
  ["gluten", Wheat], ["ble", Wheat], ["crustace", Shrimp], ["crevette", Shrimp], ["oeuf", Egg], ["poisson", Fish], ["arachide", Bean], ["cacahuete", Bean], ["soja", Bean], ["lait", Milk], ["lactose", Milk],
  ["fruits a coque", Nut], ["noisette", Nut], ["noix", Nut], ["amande", Nut], ["celeri", LeafyGreen], ["moutarde", Flower], ["sesame", Droplets], ["sulfite", FlaskConical], ["lupin", Sprout], ["mollusque", Shell], ["huitre", Shell], ["escargot", Snail],
  ["vegetarien", Leaf], ["vegan", Vegan], ["sans porc", PiggyBank], ["sans alcool", WineOff], ["viande", Beef], ["grossesse", Heart], ["enceinte", Heart], ["diabet", Syringe], ["allerg", Droplet],
  // Type d'événement
  ["anniversaire de mariage", Gem], ["anniversaire", Cake], ["mariage", Gem], ["fiancailles", Gem], ["seminaire", Presentation], ["affaires", Briefcase], ["professionnel", Briefcase], ["entreprise", Building2], ["famille", Users], ["enterrement", Church], ["bapteme", Church], ["communion", Church],
  ["romantique", Heart], ["presse", Newspaper], ["privatisation", KeyRound], ["voyage", Bus], ["sport", Trophy], ["fete", PartyPopper],
  // Clients
  ["vip", Crown], ["amis", Heart], ["malouin", Carte], ["commercant", Store], ["restaurateur", ChefHat], ["long a table", Hourglass], ["rapide", Zap], ["bonne table", Star], ["infirmier", Stethoscope], ["medecin", Stethoscope], ["pompier", Siren], ["policier", Shield], ["gendarme", Shield],
  // Caractère et service
  ["adorable", Smile], ["gentil", Smile], ["impoli", Frown], ["pas agreable", Frown], ["enfant bruyant", Volume2], ["bruyant", Volume2], ["enfant", Baby], ["bebe", Baby], ["mauvais commentaire", MessageSquareWarning], ["mauvais", ThumbsDown], ["dog", Dog], ["chien", Dog], ["retard", Clock],
];

/** Un mot entier au début (« vip 3 », « œufs »), jamais au milieu d'un autre (« ble » ne répond pas à « agréable ») */
const contient = (nom: string, mot: string) => { const i = nom.indexOf(mot); return i === 0 || (i > 0 && !/[a-z]/.test(nom[i - 1])); };
const connus = new Map<string, LucideIcon>();
export function iconeEtiquette(nom: string): LucideIcon {
  const cle = cleEtiquette(nom), connu = connus.get(cle);
  if (connu) return connu;
  const dessin = DESSINS.find(([mot]) => contient(cle, mot))?.[1] ?? Tag;
  if (connus.size < 500) connus.set(cle, dessin);
  return dessin;
}
