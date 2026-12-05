"""Deterministic Indian NLEM / WHO Essential Medicines verification & clinical safety filter."""

from __future__ import annotations
import re
from typing import Any

# Canonical real generic medicines aligned with NLEM India 2022 / WHO EML / ICMR STGs.
# Each entry maps lowercase drug keyword -> metadata for formulary verification & safety checks.
VERIFIED_FORMULARY: dict[str, dict[str, Any]] = {
    # Antipyretics / Analgesics
    "paracetamol": {
        "canonical": "Paracetamol (Acetaminophen)",
        "classes": {"analgesic", "antipyretic"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "acetaminophen": {
        "canonical": "Paracetamol (Acetaminophen)",
        "classes": {"analgesic", "antipyretic"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "ibuprofen": {
        "canonical": "Ibuprofen",
        "classes": {"nsaid", "analgesic"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "diclofenac": {
        "canonical": "Diclofenac",
        "classes": {"nsaid", "analgesic"},
        "guideline_ref": "NLEM India 2022",
    },
    "aceclofenac": {
        "canonical": "Aceclofenac",
        "classes": {"nsaid", "analgesic"},
        "guideline_ref": "Indian Orthopedic STG",
    },
    "naproxen": {
        "canonical": "Naproxen",
        "classes": {"nsaid", "analgesic"},
        "guideline_ref": "WHO EML",
    },
    "ketorolac": {
        "canonical": "Ketorolac",
        "classes": {"nsaid", "analgesic"},
        "guideline_ref": "NLEM India 2022",
    },
    "etoricoxib": {
        "canonical": "Etoricoxib",
        "classes": {"nsaid", "cox2", "sulfa_caution"},
        "guideline_ref": "Indian Orthopedic STG",
    },
    "tramadol": {
        "canonical": "Tramadol",
        "classes": {"opioid_analgesic"},
        "guideline_ref": "NLEM India 2022",
    },
    "aspirin": {
        "canonical": "Aspirin (Acetylsalicylic Acid)",
        "classes": {"nsaid", "antiplatelet", "salicylate"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    # GI / Hydration / Antiemetics
    "oral rehydration salts": {
        "canonical": "Oral Rehydration Salts (WHO Low-Osmolarity ORS)",
        "classes": {"hydration"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "ors": {
        "canonical": "Oral Rehydration Salts (WHO Low-Osmolarity ORS)",
        "classes": {"hydration"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "ringer": {
        "canonical": "Ringer's Lactate (Compound Sodium Lactate IV)",
        "classes": {"iv_fluid"},
        "guideline_ref": "NVBDCP Dengue Guidelines / WHO EML",
    },
    "normal saline": {
        "canonical": "0.9% Sodium Chloride (Normal Saline IV)",
        "classes": {"iv_fluid"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "ondansetron": {
        "canonical": "Ondansetron",
        "classes": {"antiemetic"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "domperidone": {
        "canonical": "Domperidone",
        "classes": {"antiemetic"},
        "guideline_ref": "NLEM India 2022",
    },
    "pantoprazole": {
        "canonical": "Pantoprazole",
        "classes": {"ppi"},
        "guideline_ref": "NLEM India 2022",
    },
    "omeprazole": {
        "canonical": "Omeprazole",
        "classes": {"ppi"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "rabeprazole": {
        "canonical": "Rabeprazole",
        "classes": {"ppi"},
        "guideline_ref": "ICMR GI STG",
    },
    "famotidine": {
        "canonical": "Famotidine",
        "classes": {"h2_blocker"},
        "guideline_ref": "ICMR GI STG",
    },
    "sucralfate": {
        "canonical": "Sucralfate",
        "classes": {"mucosal_protectant"},
        "guideline_ref": "NLEM India 2022",
    },
    "racecadotril": {
        "canonical": "Racecadotril",
        "classes": {"antidiarrheal"},
        "guideline_ref": "IAP / ICMR Diarrhea STG",
    },
    "zinc": {
        "canonical": "Zinc Sulfate",
        "classes": {"supplement"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    # Respiratory / ENT / Allergy
    "cetirizine": {
        "canonical": "Cetirizine",
        "classes": {"antihistamine"},
        "guideline_ref": "NLEM India 2022",
    },
    "levocetirizine": {
        "canonical": "Levocetirizine",
        "classes": {"antihistamine"},
        "guideline_ref": "ICMR ENT STG",
    },
    "fexofenadine": {
        "canonical": "Fexofenadine",
        "classes": {"antihistamine"},
        "guideline_ref": "ARIA / ICMR Allergic Rhinitis STG",
    },
    "loratadine": {
        "canonical": "Loratadine",
        "classes": {"antihistamine"},
        "guideline_ref": "WHO EML",
    },
    "montelukast": {
        "canonical": "Montelukast",
        "classes": {"leukotriene_antagonist"},
        "guideline_ref": "GINA / ICMR Asthma STG",
    },
    "chlorhexidine": {
        "canonical": "Chlorhexidine 0.2% Oral Rinse",
        "classes": {"topical_antiseptic"},
        "guideline_ref": "WHO EML / ICMR ENT STG",
    },
    "saline nasal": {
        "canonical": "Isotonic Saline Nasal Spray",
        "classes": {"topical_nasal"},
        "guideline_ref": "ICMR URTI STG",
    },
    "salbutamol": {
        "canonical": "Salbutamol (Albuterol)",
        "classes": {"bronchodilator"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "budesonide": {
        "canonical": "Budesonide",
        "classes": {"inhaled_corticosteroid"},
        "guideline_ref": "WHO EML / GINA",
    },
    "ipratropium": {
        "canonical": "Ipratropium Bromide",
        "classes": {"anticholinergic_bronchodilator"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "fluticasone": {
        "canonical": "Fluticasone Propionate / Furoate",
        "classes": {"nasal_steroid"},
        "guideline_ref": "ARIA Allergic Rhinitis Guidelines",
    },
    "dextromethorphan": {
        "canonical": "Dextromethorphan",
        "classes": {"antitussive"},
        "guideline_ref": "ICMR Cough STG",
    },
    "ambroxol": {
        "canonical": "Ambroxol",
        "classes": {"mucolytic"},
        "guideline_ref": "Indian Respiratory STG",
    },
    # Antimicrobials (guideline-restricted)
    "amoxicillin": {
        "canonical": "Amoxicillin",
        "classes": {"penicillin", "beta_lactam", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "clavulanate": {
        "canonical": "Amoxicillin + Clavulanic Acid",
        "classes": {"penicillin", "beta_lactam", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "azithromycin": {
        "canonical": "Azithromycin",
        "classes": {"macrolide", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "cefixime": {
        "canonical": "Cefixime",
        "classes": {"cephalosporin", "beta_lactam", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / NLEM India 2022",
    },
    "cefuroxime": {
        "canonical": "Cefuroxime",
        "classes": {"cephalosporin", "beta_lactam", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG",
    },
    "ceftriaxone": {
        "canonical": "Ceftriaxone",
        "classes": {"cephalosporin", "beta_lactam", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "ciprofloxacin": {
        "canonical": "Ciprofloxacin",
        "classes": {"fluoroquinolone", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "levofloxacin": {
        "canonical": "Levofloxacin",
        "classes": {"fluoroquinolone", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG",
    },
    "nitrofurantoin": {
        "canonical": "Nitrofurantoin",
        "classes": {"urinary_antiseptic", "antibiotic"},
        "guideline_ref": "ICMR UTI STG / WHO EML",
    },
    "fosfomycin": {
        "canonical": "Fosfomycin Trometamol",
        "classes": {"urinary_antibiotic", "antibiotic"},
        "guideline_ref": "ICMR UTI STG / WHO EML",
    },
    "doxycycline": {
        "canonical": "Doxycycline",
        "classes": {"tetracycline", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "metronidazole": {
        "canonical": "Metronidazole",
        "classes": {"nitroimidazole", "antibiotic"},
        "guideline_ref": "ICMR Antimicrobial STG / WHO EML",
    },
    "albendazole": {
        "canonical": "Albendazole",
        "classes": {"anthelmintic"},
        "guideline_ref": "WHO EML / NLEM India 2022",
    },
    "oseltamivir": {
        "canonical": "Oseltamivir",
        "classes": {"antiviral"},
        "guideline_ref": "MoHFW Influenza Guidelines / WHO EML",
    },
    # Chronic / Cardiometabolic / Neurological
    "metformin": {
        "canonical": "Metformin",
        "classes": {"biguanide"},
        "guideline_ref": "RSSDI / WHO EML",
    },
    "amlodipine": {
        "canonical": "Amlodipine",
        "classes": {"ccb"},
        "guideline_ref": "ICMR Hypertension STG / WHO EML",
    },
    "telmisartan": {
        "canonical": "Telmisartan",
        "classes": {"arb"},
        "guideline_ref": "ICMR Hypertension STG",
    },
    "atorvastatin": {
        "canonical": "Atorvastatin",
        "classes": {"statin"},
        "guideline_ref": "ICMR CVD STG / WHO EML",
    },
    "sumatriptan": {
        "canonical": "Sumatriptan",
        "classes": {"triptan"},
        "guideline_ref": "WHO EML / Migraine STG",
    },
    "betahistine": {
        "canonical": "Betahistine",
        "classes": {"antivertigo"},
        "guideline_ref": "ICMR ENT STG",
    },
    "prednisolone": {
        "canonical": "Prednisolone",
        "classes": {"corticosteroid"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
    "hydrocortisone": {
        "canonical": "Hydrocortisone",
        "classes": {"corticosteroid"},
        "guideline_ref": "NLEM India 2022 / WHO EML",
    },
}


ALLERGY_CLASS_CONFLICTS: list[tuple[tuple[str, ...], set[str], str]] = [
    (("sulfa", "sulfonamide", "cotrimoxazole", "bactrim", "sulfamethoxazole"), {"sulfonamide", "sulfa_caution"}, "Sulfa allergy"),
    (("penicillin", "amoxicillin", "ampicillin", "augmentin", "beta-lactam", "beta lactam"), {"penicillin"}, "Penicillin / beta-lactam allergy"),
    (("cephalosporin", "cefixime", "ceftriaxone", "cefuroxime"), {"cephalosporin"}, "Cephalosporin allergy"),
    (("nsaid", "ibuprofen", "diclofenac", "aspirin", "naproxen", "painkiller"), {"nsaid", "salicylate"}, "NSAID / Aspirin allergy"),
    (("paracetamol", "acetaminophen", "crocin", "dolo"), {"antipyretic"}, "Paracetamol allergy"),
    (("macrolide", "azithromycin", "erythromycin", "clarithromycin"), {"macrolide"}, "Macrolide allergy"),
    (("fluoroquinolone", "ciprofloxacin", "levofloxacin", "ofloxacin"), {"fluoroquinolone"}, "Fluoroquinolone allergy"),
    (("metronidazole", "flagyl"), {"nitroimidazole"}, "Metronidazole allergy"),
]


def _match_formulary_entries(med_name: str) -> list[dict[str, Any]]:
    lower = (med_name or "").lower()
    matches: list[dict[str, Any]] = []
    seen_canon: set[str] = set()
    for key, info in VERIFIED_FORMULARY.items():
        if re.search(rf"\b{re.escape(key)}\b", lower) or (len(key) >= 6 and key in lower):
            if info["canonical"] not in seen_canon:
                seen_canon.add(info["canonical"])
                matches.append(info)
    return matches


def _parse_age(age_sex: str) -> int | None:
    m = re.search(r"(\d{1,3})", age_sex or "")
    return int(m.group(1)) if m else None


def validate_and_filter_medications(
    medications: list[dict[str, Any]],
    allergies: str,
    age_sex: str,
    assessment: str,
    intake_text: str,
    doctor_text: str,
) -> tuple[list[dict[str, Any]], list[str]]:
    """
    Validates LLM-suggested medicines against real WHO/NLEM formulary entries,
    patient allergies, age/pregnancy restrictions, and clinical contraindications.
    Returns (verified_medications, safety_notes).
    """
    clinical_blob = " ".join([assessment or "", intake_text or "", doctor_text or ""]).lower()
    allergy_blob = (allergies or "").lower()
    safety_notes: list[str] = []

    if len((intake_text or "").strip()) + len((doctor_text or "").strip()) < 15:
        safety_notes.append("Insufficient clinical history to recommend medications; physician examination required.")
        return [], safety_notes

    age = _parse_age(age_sex)
    is_pediatric = age is not None and age < 18
    is_elderly = age is not None and age >= 65
    is_pregnant = bool(re.search(r"\b(pregnan|trimester|gestation|antenatal|lactat|breastfeed)\b", clinical_blob))

    bleed_or_dengue = bool(
        re.search(
            r"\b(dengue|thrombocytop|platelet|hemorrhag|haemorrhag|bleed|melena|hematemesis|peptic ulcer|gi bleed|gastritis)\b",
            clinical_blob,
        )
    )
    renal_impairment = bool(re.search(r"\b(ckd|chronic kidney|renal failure|elevated creatinine|aki)\b", clinical_blob))
    surgical_npo = bool(re.search(r"\b(npo|nil per oral|appendicit|bowel obstruction|perforat|acute abdomen)\b", clinical_blob))

    verified: list[dict[str, Any]] = []
    for raw_med in medications or []:
        if not isinstance(raw_med, dict):
            continue
        med_name = str(raw_med.get("medicine") or "").strip()
        dosage = str(raw_med.get("dosage_frequency") or "").strip()
        indication = str(raw_med.get("indication") or "").strip()
        caution = str(raw_med.get("clinical_caution") or "").strip()

        if not med_name or not dosage:
            continue

        matched_entries = _match_formulary_entries(med_name)
        if not matched_entries:
            safety_notes.append(f"Blocked unverified medication '{med_name}' (not matched in NLEM/WHO Essential Medicines formulary).")
            continue

        combined_classes: set[str] = set()
        guidelines: list[str] = []
        for entry in matched_entries:
            combined_classes |= entry["classes"]
            if entry["guideline_ref"] not in guidelines:
                guidelines.append(entry["guideline_ref"])

        # 1. Allergy check
        blocked_reason = None
        for allergy_terms, blocked_classes, label in ALLERGY_CLASS_CONFLICTS:
            if any(term in allergy_blob for term in allergy_terms) and (combined_classes & blocked_classes):
                blocked_reason = f"Blocked '{med_name}' due to reported {label}."
                break
        if blocked_reason:
            safety_notes.append(blocked_reason)
            continue

        # 2. Dengue / bleeding / renal NSAID contraindication
        if (bleed_or_dengue or renal_impairment) and (combined_classes & {"nsaid", "salicylate"}):
            reason = "thrombocytopenia/bleeding risk" if bleed_or_dengue else "renal impairment"
            safety_notes.append(f"Blocked NSAID '{med_name}' due to {reason}.")
            continue

        # 3. Pediatric (<18) & Pregnancy safety filters
        if is_pediatric and (combined_classes & {"fluoroquinolone", "tetracycline"}):
            safety_notes.append(f"Blocked '{med_name}' (contraindicated in pediatric patient age {age}).")
            continue
        if is_pregnant and (combined_classes & {"fluoroquinolone", "tetracycline", "arb", "statin", "nsaid"}):
            safety_notes.append(f"Blocked '{med_name}' due to pregnancy/lactation contraindication.")
            continue

        # 4. NPO / surgical warning for oral meds
        if surgical_npo and "iv" not in (med_name + " " + dosage).lower() and not (combined_classes & {"iv_fluid"}):
            safety_notes.append(f"Withheld oral medication '{med_name}' while patient is NPO / surgical candidate.")
            continue

        extra_cautions: list[str] = []
        if is_pediatric:
            extra_cautions.append(f"Verify weight-based pediatric dosing (Age {age}y).")
        if is_elderly and (combined_classes & {"nsaid", "opioid_analgesic"}):
            extra_cautions.append(f"Elderly patient (Age {age}y): verify renal function and lowest effective dose.")
        if "penicillin" in allergy_blob and (combined_classes & {"cephalosporin"}):
            extra_cautions.append("Confirm cephalosporin cross-reactivity status given penicillin allergy.")

        final_caution = " ".join(part for part in [caution, *extra_cautions] if part).strip()
        verified.append(
            {
                "medicine": med_name,
                "dosage_frequency": dosage,
                "indication": indication,
                "clinical_caution": final_caution or "Verify allergies, vitals, and renal/hepatic status before dispensing.",
                "guideline_ref": " · ".join(guidelines),
                "verified_formulary": True,
            }
        )

    return verified[:4], safety_notes


def check_doctor_medications_advisory(
    medications: list[dict[str, Any]],
    allergies: str,
    age_sex: str,
    assessment: str,
    intake_text: str,
    doctor_text: str,
) -> tuple[list[dict[str, Any]], list[str]]:
    """
    Preserves all doctor-entered prescriptions while running advisory allergy &
    contraindication checks (never silently drops a physician's explicit order).
    """
    clinical_blob = " ".join([assessment or "", intake_text or "", doctor_text or ""]).lower()
    allergy_blob = (allergies or "").lower()
    age = _parse_age(age_sex)
    is_pediatric = age is not None and age < 18
    bleed_or_dengue = bool(
        re.search(
            r"\b(dengue|thrombocytop|platelet|hemorrhag|haemorrhag|bleed|melena|hematemesis|peptic ulcer|gi bleed)\b",
            clinical_blob,
        )
    )

    cleaned: list[dict[str, Any]] = []
    warnings: list[str] = []

    for raw_med in medications or []:
        if not isinstance(raw_med, dict):
            continue
        med_name = str(raw_med.get("medicine") or "").strip()
        dosage = str(raw_med.get("dosage_frequency") or "").strip()
        indication = str(raw_med.get("indication") or "").strip()
        caution = str(raw_med.get("clinical_caution") or "").strip()
        if not med_name:
            continue

        matched_entries = _match_formulary_entries(med_name)
        combined_classes: set[str] = set()
        guidelines: list[str] = []
        for entry in matched_entries:
            combined_classes |= entry["classes"]
            if entry["guideline_ref"] not in guidelines:
                guidelines.append(entry["guideline_ref"])

        item_warnings: list[str] = []
        for allergy_terms, blocked_classes, label in ALLERGY_CLASS_CONFLICTS:
            if any(term in allergy_blob for term in allergy_terms) and (combined_classes & blocked_classes):
                item_warnings.append(f"Allergy Alert: '{med_name}' conflicts with reported {label}.")
        if bleed_or_dengue and (combined_classes & {"nsaid", "salicylate"}):
            item_warnings.append(f"Clinical Alert: '{med_name}' is an NSAID; risky with dengue/thrombocytopenia.")
        if is_pediatric and (combined_classes & {"fluoroquinolone", "tetracycline"}):
            item_warnings.append(f"Pediatric Alert: '{med_name}' is typically contraindicated at age {age}.")

        warnings.extend(item_warnings)
        cleaned.append(
            {
                "medicine": med_name,
                "dosage_frequency": dosage or "As directed by physician",
                "indication": indication or "Physician prescribed therapy",
                "clinical_caution": caution or (" ".join(item_warnings) if item_warnings else "Prescribed by attending physician."),
                "guideline_ref": " · ".join(guidelines) if guidelines else "Doctor Prescribed",
                "verified_formulary": bool(guidelines),
                "prescribed_by_doctor": True,
            }
        )

    return cleaned, warnings
