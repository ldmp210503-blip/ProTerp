import type { PracticeModeKind } from '../types';

export interface PresetScenario {
  id: string;
  category: string;
  title: string;
  preview: string;
  mode: PracticeModeKind;
  prompt: string;
  defaultTurns: number;
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  // =========================================================================
  // 1. MÉDICO (6 escenarios)
  // =========================================================================
  {
    id: 'gastro-dr-dan',
    category: 'Médico',
    title: 'Gastroenterología · Dr. Dan',
    preview:
      '«Hello, I’m Dr. Dan, I’ll be helping you in gastroenterology today…» — consulta, síntomas y seguimiento.',
    mode: 'scenario',
    prompt:
      'Roleplay a realistic gastroenterology consultation. Start as Dr. Dan introducing yourself ("Hello, I am Dr. Dan, I will be helping you in gastroenterology today" or equivalent in the chosen language). Cover chief complaint (stomach pain/reflux), symptom duration, diet/medications, endoscopy explanation, and follow-up plan.',
    defaultTurns: 6,
  },
  {
    id: 'er-triage',
    category: 'Médico',
    title: 'Urgencias · Triage',
    preview: 'Evaluación inicial: nivel de dolor, alergias, medicamentos actuales y signos de alerta.',
    mode: 'scenario',
    prompt:
      'Roleplay an emergency room triage intake between a triage nurse and a patient with acute symptoms. Cover pain scale (1 to 10), onset time, known allergies, current prescriptions, blood pressure reading, and next steps.',
    defaultTurns: 6,
  },
  {
    id: 'pediatrics-checkup',
    category: 'Médico',
    title: 'Pediatría · Control y Vacunas',
    preview: 'Fiebre, dosis según peso, esquema de vacunación, alimentación y signos de alerta.',
    mode: 'scenario',
    prompt:
      'Roleplay a pediatric clinic visit for a young child with mild fever and a scheduled vaccine checkup. Cover weight-based acetaminophen dosage in milliliters, vaccination schedule, hydration/feeding tips, and warning signs to return.',
    defaultTurns: 6,
  },
  {
    id: 'cardiology-hypertension',
    category: 'Médico',
    title: 'Cardiología · Presión Arterial y EKG',
    preview: 'Palpitaciones, monitoreo de presión en casa, ajuste de betabloqueadores y prueba de esfuerzo.',
    mode: 'scenario',
    prompt:
      'Roleplay a cardiology follow-up appointment for elevated blood pressure and occasional palpitations. Cover home blood pressure log numbers, EKG results, adjusting medication dosage, low-sodium diet recommendations, and scheduling a stress test.',
    defaultTurns: 6,
  },
  {
    id: 'prenatal-obgyn',
    category: 'Médico',
    title: 'Obstetricia · Control Prenatal',
    preview: 'Ecografía, vitaminas prenatales, prueba de glucosa gestacional y señales de parto prematuro.',
    mode: 'scenario',
    prompt:
      'Roleplay a second-trimester prenatal OB/GYN visit. Cover fetal heartbeat check, anatomy ultrasound results, prenatal vitamins and iron intake, scheduling the gestational diabetes glucose test, and warning signs to call labor and delivery.',
    defaultTurns: 6,
  },
  {
    id: 'dental-root-canal',
    category: 'Médico',
    title: 'Odontología · Dolor de Muela y Procedimiento',
    preview: 'Radiografía dental, anestesia local, plan de endodoncia, presupuesto y cuidados posteriores.',
    mode: 'scenario',
    prompt:
      'Roleplay a dental clinic consultation for severe molar toothache and gum swelling. Cover digital X-ray findings, local anesthesia explanation, root canal versus extraction options, antibiotic prescription, and post-procedure care.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 2. FARMACIA (6 escenarios)
  // =========================================================================
  {
    id: 'pharmacy-rx',
    category: 'Farmacia',
    title: 'Farmacia · Antibiótico y Dosificación',
    preview: 'Indicaciones de receta, horarios de toma, efectos secundarios y precauciones con alimentos.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist counseling a patient picking up a new antibiotic and stomach protector. Cover exact dosage schedule every 8 hours, taking with food, completing the full 10-day course, common side effects, and when to call the doctor.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-insulin-pen',
    category: 'Farmacia',
    title: 'Farmacia · Pluma de Insulina y Glucómetro',
    preview: 'Unidades diarias, zonas de inyección, refrigeración, tiras reactivas e hipoglucemia.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist instructing a patient on using a new basal insulin pen and blood glucose monitor. Cover priming the needle, dialing exact units, rotating injection sites, refrigerator storage temperatures, and recognizing low blood sugar symptoms.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-drug-interaction',
    category: 'Farmacia',
    title: 'Farmacia · Interacción de Medicamentos',
    preview: 'Alerta por anticoagulantes y antiinflamatorios, alternativa segura y verificación de alergias.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist flagging a potential drug interaction between a blood thinner and an over-the-counter pain reliever. Cover verifying current medication list, bleeding risk warning, recommending a safer alternative, and confirming sulfa/penicillin allergies.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-asthma-inhaler',
    category: 'Farmacia',
    title: 'Farmacia · Inhalador de Asma y Espaciador',
    preview: 'Diferencia entre inhalador de rescate y mantenimiento, técnica de inhalación y enjuague.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist teaching a parent how to use a daily controller inhaler versus a rescue albuterol inhaler with a spacer chamber. Cover shaking the canister, counting puffs, rinsing the mouth afterward, and checking the dose counter.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-prior-auth-refill',
    category: 'Farmacia',
    title: 'Farmacia · Renovación y Autorización Previa',
    preview: 'Receta sin repeticiones, contacto con el médico, genérico equivalente y copago.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacy counter conversation when a refill requires insurance prior authorization and doctor renewal. Cover explaining the pending status, offering an FDA-approved generic alternative, checking copay cost, and arranging a 3-day emergency bridge supply.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-pediatric-liquid',
    category: 'Farmacia',
    title: 'Farmacia · Suspensión Pediátrica',
    preview: 'Medición exacta con jeringa oral en mililitros, agitar antes de usar y fecha de descarte.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist explaining how to administer a pediatric liquid suspension. Cover shaking the bottle well, measuring exact milliliters with the oral syringe instead of a kitchen spoon, keeping it refrigerated, and discarding unused liquid after 14 days.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 3. SERVICIOS (6 escenarios)
  // =========================================================================
  {
    id: 'insurance-support',
    category: 'Servicios',
    title: 'Seguro Médico · Cobertura y Copago',
    preview: 'Verificación de póliza, copago, deducible y autorización previa para un estudio.',
    mode: 'scenario',
    prompt:
      'Roleplay a health insurance member services call about prior authorization for an ultrasound, copay amount, in-network clinic options, annual deductible balance, and claim reference number.',
    defaultTurns: 6,
  },
  {
    id: 'services-electric-utility',
    category: 'Servicios',
    title: 'Servicios Públicos · Luz y Plan de Pago',
    preview: 'Aviso de desconexión, verificación de cuenta, acuerdo en cuotas y asistencia energética.',
    mode: 'scenario',
    prompt:
      'Roleplay a customer call with an electric utility company regarding a high winter bill and disconnection notice. Cover verifying service address and account number, setting up a 6-month installment plan, applying for low-income energy assistance, and confirmation number.',
    defaultTurns: 6,
  },
  {
    id: 'services-dmv-license',
    category: 'Servicios',
    title: 'Trámites · Renovación de Licencia (DMV)',
    preview: 'Comprobantes de domicilio, examen visual, cambio de dirección y costo de renovación.',
    mode: 'scenario',
    prompt:
      'Roleplay a Department of Motor Vehicles appointment for renewing a driver’s license and upgrading to REAL ID. Cover acceptable proof of residency documents, vision screening instructions, updating mailing address, fee payment, and temporary paper license validity.',
    defaultTurns: 6,
  },
  {
    id: 'services-social-benefits',
    category: 'Servicios',
    title: 'Servicios Sociales · Renovación de Beneficios',
    preview: 'Entrevista de recertificación, comprobantes de ingresos, dependientes y fecha límite.',
    mode: 'scenario',
    prompt:
      'Roleplay a public benefits recertification interview with a caseworker for food and family assistance (SNAP/Medicaid). Cover household size, monthly gross income pay stubs, rent/utility expenses, document upload deadline, and benefit card renewal.',
    defaultTurns: 6,
  },
  {
    id: 'services-airline-baggage',
    category: 'Servicios',
    title: 'Viajes · Vuelo Cancelado y Equipaje',
    preview: 'Reubicación en vuelo alternativo, vale de hotel, maleta demorada y número de reclamo.',
    mode: 'scenario',
    prompt:
      'Roleplay an airport customer service desk conversation after a connecting flight cancellation and delayed checked bag. Cover rebooking options, meal and hotel vouchers, baggage tag tracking number, delivery address, and reimbursement policy.',
    defaultTurns: 6,
  },
  {
    id: 'services-community-clinic',
    category: 'Servicios',
    title: 'Atención Comunitaria · Cita y Descuento por Escala',
    preview: 'Registro como paciente nuevo, tarifa reducida según ingresos y documentos requeridos.',
    mode: 'scenario',
    prompt:
      'Roleplay a community health center registration intake for a new uninsured patient applying for a sliding-fee discount program. Cover personal info verification, family income bracket, minimum flat visit fee, required ID documents, and booking the first checkup.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 4. LEGAL (6 escenarios)
  // =========================================================================
  {
    id: 'legal-intake',
    category: 'Legal',
    title: 'Inmigración · Entrevista Inicial',
    preview: 'Verificación de identidad, fechas de entrada, documentos y aclaraciones formales.',
    mode: 'scenario',
    prompt:
      'Roleplay a formal immigration legal intake interview with accurate register. Cover identity confirmation, date and place of entry, address history, hearing date notice, supporting documents, and confidentiality oath reminder.',
    defaultTurns: 6,
  },
  {
    id: 'legal-traffic-court',
    category: 'Legal',
    title: 'Corte de Tránsito · Audiencia y Multa',
    preview: 'Declaración ante el juez, escuela de manejo, reducción de puntos y plan de pago.',
    mode: 'scenario',
    prompt:
      'Roleplay a traffic court arraignment hearing before a judge regarding a speeding citation. Cover explaining the charge, plea options (guilty, not guilty, no contest), traffic school eligibility to avoid license points, fine amount, and payment deadline.',
    defaultTurns: 6,
  },
  {
    id: 'legal-family-custody',
    category: 'Legal',
    title: 'Derecho Familiar · Mediación de Custodia',
    preview: 'Calendario de visitas, días festivos, manutención infantil y acuerdos escritos.',
    mode: 'scenario',
    prompt:
      'Roleplay a family court mediation session discussing a parenting plan and child support. Cover weekday and weekend visitation schedules, school holiday rotations, communication guidelines between parents, healthcare cost sharing, and signing the stipulation.',
    defaultTurns: 6,
  },
  {
    id: 'legal-workplace-injury',
    category: 'Legal',
    title: 'Laboral · Accidente de Trabajo',
    preview: 'Reporte del incidente, testigos, incapacidad temporal y compensación laboral.',
    mode: 'scenario',
    prompt:
      'Roleplay a legal consultation with a workers’ compensation attorney after a warehouse back injury. Cover exact date and how the injury occurred, reporting to the supervisor, medical evaluation records, wage replacement benefits, and claim filing steps.',
    defaultTurns: 6,
  },
  {
    id: 'legal-small-claims',
    category: 'Legal',
    title: 'Reclamos Menores · Contrato Incumplido',
    preview: 'Exposición de pruebas, facturas, recibos, monto reclamado y notificación formal.',
    mode: 'scenario',
    prompt:
      'Roleplay a small claims court preparation interview about an unpaid home remodeling deposit. Cover summarizing the written agreement, presenting receipts and text messages as exhibits, exact dollar amount claimed, serving the defendant, and hearing date.',
    defaultTurns: 6,
  },
  {
    id: 'legal-notary-power-attorney',
    category: 'Legal',
    title: 'Notaría · Poder Legal y Declaración Jurada',
    preview: 'Alcance del poder, identificación oficial, firma voluntaria y vigencia del documento.',
    mode: 'scenario',
    prompt:
      'Roleplay a legal office meeting explaining a limited Power of Attorney and sworn affidavit before signing. Cover verifying government photo ID, explaining specific financial or medical authority granted, confirming voluntary consent, revocation rights, and notarization.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 5. AGILIDAD (6 escenarios)
  // =========================================================================
  {
    id: 'rapid-drills',
    category: 'Agilidad',
    title: 'Frases Sueltas · Entrenamiento Rápido',
    preview: 'Oraciones cortas e independientes para practicar retención, precisión y rapidez.',
    mode: 'drills',
    prompt:
      'Deliver varied standalone consecutive interpreting sentences mixing healthcare, customer service, and everyday professional situations, increasing slightly in precision.',
    defaultTurns: 8,
  },
  {
    id: 'drills-numbers-dates',
    category: 'Agilidad',
    title: 'Números, Fechas y Cantidades Exactas',
    preview: 'Fechas de nacimiento (21/05/2003), teléfonos, códigos postales, dosis y montos.',
    mode: 'drills',
    prompt:
      'Deliver standalone consecutive interpreting sentences packed with exact dates of birth, phone numbers, policy numbers, medication dosages in milligrams, dollar amounts with cents, and percentages to sharpen numerical retention.',
    defaultTurns: 8,
  },
  {
    id: 'drills-medical-terms',
    category: 'Agilidad',
    title: 'Ráfaga de Terminología Médica',
    preview: 'Síntomas, diagnósticos, estudios clínicos e indicaciones médicas en frases ágiles.',
    mode: 'drills',
    prompt:
      'Deliver standalone high-precision medical interpreting sentences covering symptoms, diagnostic tests (MRI, biopsy, blood panel), chronic conditions, surgical prep, and discharge instructions.',
    defaultTurns: 8,
  },
  {
    id: 'drills-legal-formal',
    category: 'Agilidad',
    title: 'Registro Formal · Expresiones Legales',
    preview: 'Fórmulas formales de cortes, juramentos, derechos y trato cortés con «usted».',
    mode: 'drills',
    prompt:
      'Deliver standalone formal legal and administrative interpreting sentences featuring oaths, deadlines, statutory rights, sworn statements, and official instructions requiring crisp formal register.',
    defaultTurns: 8,
  },
  {
    id: 'drills-idioms-everyday',
    category: 'Agilidad',
    title: 'Modismos y Expresiones Cotidianas',
    preview: 'Giros naturales del habla diaria sin traducir literalmente palabra por palabra.',
    mode: 'drills',
    prompt:
      'Deliver standalone natural conversational sentences containing common idioms, phrasal verbs, and colloquialisms used in real calls so the interpreter practices conveying exact meaning rather than literal word-for-word translation.',
    defaultTurns: 8,
  },
  {
    id: 'drills-memory-long-segments',
    category: 'Agilidad',
    title: 'Retención de Memoria · Bloques Dobles',
    preview: 'Segmentos de 2 oraciones encadenadas con varios datos clave para entrenar la memoria.',
    mode: 'drills',
    prompt:
      'Deliver standalone two-sentence consecutive interpreting chunks containing 3 to 4 distinct facts per turn (names, times, locations, and conditions) to train short-term memory and note-taking accuracy.',
    defaultTurns: 8,
  },

  // =========================================================================
  // 6. BANCA (6 escenarios)
  // =========================================================================
  {
    id: 'banking-fraud',
    category: 'Banca',
    title: 'Banca · Fraude y Tarjetas',
    preview: 'Cargo no reconocido, bloqueo preventivo, verificación de fechas/montos y reposición.',
    mode: 'scenario',
    prompt:
      'Roleplay a bank fraud department call about an unrecognized debit card charge. Cover identity verification (date of birth, last 4 digits, billing address), transaction date and exact dollar amount, freezing the card, filing a dispute claim number, and replacement card delivery.',
    defaultTurns: 6,
  },
  {
    id: 'banking-open-account',
    category: 'Banca',
    title: 'Banca · Apertura de Cuenta de Cheques',
    preview: 'Requisitos de identificación, depósito mínimo, comisiones mensuales y banca móvil.',
    mode: 'scenario',
    prompt:
      'Roleplay a bank branch appointment to open a checking and savings account. Cover acceptable forms of ID, minimum opening deposit, monthly maintenance fee waivers with direct deposit, overdraft protection options, and setting up mobile banking alerts.',
    defaultTurns: 6,
  },
  {
    id: 'banking-wire-transfer',
    category: 'Banca',
    title: 'Banca · Transferencia Internacional',
    preview: 'Código SWIFT/IBAN, tipo de cambio, comisión por envío y tiempo de acreditación.',
    mode: 'scenario',
    prompt:
      'Roleplay a banking call assisting a client with an international wire transfer. Cover beneficiary full name and bank account/IBAN, SWIFT code, exchange rate and wire fee disclosure, transfer tracking reference, and estimated business days for arrival.',
    defaultTurns: 6,
  },
  {
    id: 'banking-mortgage-loan',
    category: 'Banca',
    title: 'Banca · Preaprobación Hipotecaria',
    preview: 'Tasa fija vs. variable, enganche, historial crediticio, impuestos y costos de cierre.',
    mode: 'scenario',
    prompt:
      'Roleplay a mortgage loan officer consultation for a first-time homebuyer. Cover pre-approval letter requirements, credit score review, fixed versus adjustable interest rates, down payment percentage, escrow for property taxes, and estimated closing costs.',
    defaultTurns: 6,
  },
  {
    id: 'banking-credit-dispute',
    category: 'Banca',
    title: 'Banca · Aclaración de Estado de Cuenta',
    preview: 'Cargo duplicado, intereses por pago tardío, crédito provisional y fecha de corte.',
    mode: 'scenario',
    prompt:
      'Roleplay a credit card billing support call regarding a duplicate merchant charge and a late fee waiver request. Cover statement closing date, minimum payment due, issuing a provisional credit during investigation, setting up autopay, and confirmation code.',
    defaultTurns: 6,
  },
  {
    id: 'banking-online-lockout',
    category: 'Banca',
    title: 'Banca · Desbloqueo de Acceso Digital',
    preview: 'Código de verificación SMS, restablecimiento de contraseña y alerta de seguridad.',
    mode: 'scenario',
    prompt:
      'Roleplay a bank security support call helping a customer locked out of online banking after multiple failed login attempts. Cover security verification questions, sending a one-time passcode, resetting the password safely, reviewing recent logins, and avoiding phishing scams.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 7. EDUCACIÓN (6 escenarios)
  // =========================================================================
  {
    id: 'school-parent-meeting',
    category: 'Educación',
    title: 'Escuela · Reunión con Padres',
    preview: 'Calificaciones, asistencia, apoyo de tutoría, plan académico y calendario escolar.',
    mode: 'scenario',
    prompt:
      'Roleplay a parent-teacher conference at a public school. Cover recent math and reading progress, attendance dates, after-school tutoring or support accommodations, homework routines, and upcoming school calendar dates.',
    defaultTurns: 6,
  },
  {
    id: 'education-iep-meeting',
    category: 'Educación',
    title: 'Educación Especial · Plan IEP',
    preview: 'Evaluación psicopedagógica, terapia del habla, tiempo extra en exámenes y metas anuales.',
    mode: 'scenario',
    prompt:
      'Roleplay an Individualized Education Program (IEP) annual review meeting with a school specialist and parent. Cover speech therapy minutes per week, classroom accommodations like extended test time, measurable reading goals, parent consent rights, and quarterly progress reports.',
    defaultTurns: 6,
  },
  {
    id: 'education-school-enrollment',
    category: 'Educación',
    title: 'Escuela · Inscripción de Estudiante Nuevo',
    preview: 'Cartilla de vacunación, boletas previas, ruta de autobús escolar y comedor gratuito.',
    mode: 'scenario',
    prompt:
      'Roleplay a school district enrollment office visit for a newly transferred student. Cover immunization records, prior school transcripts, home language survey, school bus stop schedule, free/reduced lunch application, and emergency contact forms.',
    defaultTurns: 6,
  },
  {
    id: 'education-college-financial-aid',
    category: 'Educación',
    title: 'Universidad · Beca y Ayuda Financiera',
    preview: 'Solicitud FAFSA, subvenciones, préstamos estudiantiles, matrícula y fechas límite.',
    mode: 'scenario',
    prompt:
      'Roleplay a university financial aid advising session with a prospective student and parent. Cover completing the financial aid application, Pell grants versus subsidized student loans, work-study eligibility, tuition payment deadlines, and verification documents.',
    defaultTurns: 6,
  },
  {
    id: 'education-counselor-attendance',
    category: 'Educación',
    title: 'Consejería · Conducta y Asistencia',
    preview: 'Faltas justificadas, apoyo emocional, recuperación de tareas y seguimiento semanal.',
    mode: 'scenario',
    prompt:
      'Roleplay a high school counselor meeting with a parent about recent unexcused absences and classroom distractions. Cover distinguishing excused medical notes from truancy, emotional support resources, credit recovery plan, and weekly check-in emails.',
    defaultTurns: 6,
  },
  {
    id: 'education-nurse-allergy-plan',
    category: 'Educación',
    title: 'Enfermería Escolar · Alergias y EpiPen',
    preview: 'Plan de acción ante alergia alimentaria, autorización de medicamentos y cafetería.',
    mode: 'scenario',
    prompt:
      'Roleplay a school nurse meeting with a parent to establish an emergency food allergy action plan. Cover peanut allergy triggers, storing an EpiPen in the nurse’s office, doctor-signed medication authorization form, cafeteria safety protocols, and field trip precautions.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 8. SEGUROS (6 escenarios)
  // =========================================================================
  {
    id: 'auto-insurance-claim',
    category: 'Seguros',
    title: 'Seguro de Auto · Reclamo de Accidente',
    preview: 'Fecha y lugar del incidente, número de póliza, deducible, taller y reporte policial.',
    mode: 'scenario',
    prompt:
      'Roleplay an auto insurance claim intake call after a minor rear-end collision. Cover policy number, date/time/intersection of the accident, police report number, deductible amount, rental car coverage, and approved repair shop.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-home-water-damage',
    category: 'Seguros',
    title: 'Seguro de Hogar · Daño por Agua o Tormenta',
    preview: 'Inspección del ajustador, fotos de daños, mitigación urgente y cobertura de contenidos.',
    mode: 'scenario',
    prompt:
      'Roleplay a homeowners insurance claim call after storm roof damage and ceiling water leaks. Cover filing the claim number, emergency water mitigation receipts, scheduling the field adjuster inspection, dwelling versus personal property coverage, and deductible details.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-life-policy',
    category: 'Seguros',
    title: 'Seguro de Vida · Cotización y Beneficiarios',
    preview: 'Seguro temporal vs. permanente, prima mensual, beneficiarios y examen médico.',
    mode: 'scenario',
    prompt:
      'Roleplay a life insurance consultation explaining policy options. Cover comparing 20-year term life versus whole life coverage, monthly premium quote, naming primary and contingent beneficiaries, brief health questionnaire, and grace period terms.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-auto-renewal',
    category: 'Seguros',
    title: 'Seguro de Auto · Renovación y Descuentos',
    preview: 'Ajuste de prima, agregar conductor joven, cobertura amplia y descuento por buen historial.',
    mode: 'scenario',
    prompt:
      'Roleplay an auto insurance policy renewal review call. Cover explaining a rate increase, comparing liability-only versus full collision/comprehensive coverage, adding a family member to the policy, safe-driver discounts, and updating the vehicle VIN.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-dental-vision',
    category: 'Seguros',
    title: 'Seguro Dental · Beneficios y Límite Anual',
    preview: 'Limpiezas cubiertas al 100%, porcentaje en coronas, periodo de espera y red de dentistas.',
    mode: 'scenario',
    prompt:
      'Roleplay a dental and vision insurance benefits call. Cover 100% preventive cleanings twice a year, 80% basic fillings vs. 50% major crowns, annual maximum benefit cap, waiting periods, and finding an in-network dentist.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-roadside-tow',
    category: 'Seguros',
    title: 'Asistencia Vial · Grúa y Llanta Ponchada',
    preview: 'Ubicación exacta en carretera, distancia de remolque cubierta y tiempo estimado.',
    mode: 'scenario',
    prompt:
      'Roleplay an emergency roadside assistance dispatch call for a car breakdown on the highway. Cover verifying policy ID, exact mile marker or cross streets, vehicle make/model/color, covered towing mileage limit, safe waiting precautions, and tow truck ETA.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 9. SOPORTE (6 escenarios)
  // =========================================================================
  {
    id: 'tech-support-billing',
    category: 'Soporte',
    title: 'Soporte Técnico · Internet y Facturación',
    preview: 'Revisión de módem, número de ticket, visita técnica y crédito en la factura.',
    mode: 'scenario',
    prompt:
      'Roleplay an internet and telecom customer support call. Cover account verification, router restart diagnostics, service outage ticket number, scheduling a technician arrival window, and applying a prorated billing credit.',
    defaultTurns: 6,
  },
  {
    id: 'support-mobile-carrier',
    category: 'Soporte',
    title: 'Telefonía Móvil · Plan, Roaming y eSIM',
    preview: 'Cargos por datos internacionales, activación de eSIM, portabilidad y cambio de plan.',
    mode: 'scenario',
    prompt:
      'Roleplay a mobile carrier support call about unexpected international roaming charges and switching to a new eSIM phone. Cover verifying the account PIN, reviewing data usage dates, removing an add-on, activating the eSIM QR code, and monthly plan savings.',
    defaultTurns: 6,
  },
  {
    id: 'support-appliance-warranty',
    category: 'Soporte',
    title: 'Garantía · Reparación de Electrodoméstico',
    preview: 'Número de serie, comprobante de compra, código de error y reemplazo de pieza.',
    mode: 'scenario',
    prompt:
      'Roleplay an appliance manufacturer warranty support call for a refrigerator not cooling properly. Cover locating the model and serial number sticker, verifying purchase receipt date, troubleshooting error codes, confirming parts-and-labor warranty coverage, and booking a repair visit.',
    defaultTurns: 6,
  },
  {
    id: 'support-ecommerce-return',
    category: 'Soporte',
    title: 'Compras en Línea · Devolución y Reembolso',
    preview: 'Pedido dañado, etiqueta prepagada de envío, número de orden y reembolso a tarjeta.',
    mode: 'scenario',
    prompt:
      'Roleplay an e-commerce customer support call about receiving a damaged item. Cover confirming the order number, emailing a prepaid return shipping label, choosing between an instant replacement or full refund, and 3-to-5 business day refund timing.',
    defaultTurns: 6,
  },
  {
    id: 'support-account-security',
    category: 'Soporte',
    title: 'Soporte Digital · Recuperación de Cuenta',
    preview: 'Verificación en dos pasos, correo comprometido, cierre de sesiones y clave segura.',
    mode: 'scenario',
    prompt:
      'Roleplay a tech account recovery support call for a user noticing suspicious login alerts. Cover confirming recent legitimate devices, revoking active sessions, enabling two-factor authentication, updating the recovery email, and checking subscription charges.',
    defaultTurns: 6,
  },
  {
    id: 'support-software-subscription',
    category: 'Soporte',
    title: 'Soporte · Suscripción y Cancelación',
    preview: 'Renovación automática, prueba gratuita, reembolso proporcional y plan alternativo.',
    mode: 'scenario',
    prompt:
      'Roleplay a software customer support call regarding an automatic annual subscription renewal. Cover locating the billing email and invoice ID, explaining auto-renewal dates, offering a downgrade or cancellation, processing a courtesy refund, and sending email confirmation.',
    defaultTurns: 6,
  },

  // =========================================================================
  // 10. VIVIENDA (6 escenarios)
  // =========================================================================
  {
    id: 'housing-lease',
    category: 'Vivienda',
    title: 'Vivienda · Contrato y Reparaciones',
    preview: 'Depósito de garantía, fuga de agua, fechas de pago de renta y aviso de renovación.',
    mode: 'scenario',
    prompt:
      'Roleplay a conversation between a property manager and a tenant regarding an urgent kitchen pipe leak and lease terms. Cover maintenance entry permission, repair scheduling, security deposit rules, monthly rent due date, and 30-day renewal notice.',
    defaultTurns: 6,
  },
  {
    id: 'housing-apartment-application',
    category: 'Vivienda',
    title: 'Alquiler · Solicitud de Departamento',
    preview: 'Verificación de ingresos, revisión de crédito, depósito, mascotas y fecha de mudanza.',
    mode: 'scenario',
    prompt:
      'Roleplay a leasing office interview for an apartment rental application. Cover monthly income requirement (3x rent), background and credit check fee, refundable security deposit, pet policy and deposit, included utilities, and move-in walk-through date.',
    defaultTurns: 6,
  },
  {
    id: 'housing-moveout-deposit',
    category: 'Vivienda',
    title: 'Vivienda · Inspección de Salida y Depósito',
    preview: 'Entrega de llaves, desgaste normal vs. daños, lista desglosada y devolución en 21 días.',
    mode: 'scenario',
    prompt:
      'Roleplay a move-out inspection discussion between a landlord and departing tenant. Cover normal wear and tear versus carpet/wall repair deductions, returning all keys and garage remotes, forwarding mailing address, and the legal timeframe to return the itemized security deposit.',
    defaultTurns: 6,
  },
  {
    id: 'housing-pest-heating',
    category: 'Vivienda',
    title: 'Mantenimiento · Calefacción y Control de Plagas',
    preview: 'Falla de calentador en invierno, preparación del hogar para fumigación y seguimiento.',
    mode: 'scenario',
    prompt:
      'Roleplay a tenant calling property maintenance about a broken heating unit and requesting pest control service. Cover emergency heating repair priority, preparing kitchen cabinets before extermination, pet/child safety reentry window, and work order number.',
    defaultTurns: 6,
  },
  {
    id: 'housing-rent-assistance',
    category: 'Vivienda',
    title: 'Vivienda · Acuerdo de Renta Atrasada',
    preview: 'Recargo por mora, calendario de pagos parciales y constancia para programa de ayuda.',
    mode: 'scenario',
    prompt:
      'Roleplay a respectful conversation between a tenant and property manager to arrange a temporary payment plan for overdue rent. Cover waiving or reducing the late fee, setting exact installment dates, completing a landlord verification form for rental assistance, and signing the written agreement.',
    defaultTurns: 6,
  },
  {
    id: 'housing-hoa-rules',
    category: 'Vivienda',
    title: 'Condominio · Normas de Estacionamiento y Ruido',
    preview: 'Permiso de visitantes, horarios de silencio, cuotas de mantenimiento y reporte formal.',
    mode: 'scenario',
    prompt:
      'Roleplay a residential community manager speaking with a resident about homeowner/condo association rules. Cover guest parking permits and towing zones, quiet hours after 10 PM, trash and recycling pickup days, monthly HOA dues, and submitting a neighbor noise concern.',
    defaultTurns: 6,
  },
];

export const PRESET_CATEGORIES = [
  'Todos',
  ...Array.from(new Set(PRESET_SCENARIOS.map((p) => p.category))),
];
