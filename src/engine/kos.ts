import {
  ActionIntent,
  ChatMessage,
  GameEvent,
  GameSession,
  KosDailyEventId,
  KosNarratorEntry,
  KosSessionState,
  Participant,
  PendingInteraction,
  Scenario,
} from '../types/game';

export const KOS_DAILY_EVENTS: {
  id: KosDailyEventId;
  title: string;
  description: string;
}[] = [
  {
    id: 'air-mati',
    title: 'Air Mati Total',
    description:
      'Keran kos mampet pagi ini! Kamar mandi tidak bisa dipakai sebelum 2 kali timba air dari luar (Zona Kerja).',
  },
  {
    id: 'listrik-jepret',
    title: 'Listrik Jepret / Token Sekarat',
    description:
      'Meteran kos menjerit! Harus ada yang beli token listrik di Warung Mbak Yanti dan pasang di Teras sebelum malam.',
  },
  {
    id: 'razia-ibu-kos',
    title: 'Razia Kebersihan Ibu Kos',
    description:
      'Ibu Kos keliling kamar sore ini. Kamar rapi dapat diskon sewa Rp 10.000; yang berantakan kena denda Rp 5.000!',
  },
  {
    id: 'bonus-lembur',
    title: 'Tanggal Muda — Orderan Ramai',
    description:
      'Kebutuhan kota melonjak! Bayaran semua kerja paruh waktu naik 2x lipat sepanjang hari ini.',
  },
  {
    id: 'promo-warung',
    title: 'Promo Warung Mbak Yanti 50%',
    description:
      'Mbak Yanti lagi baik hati! Harga bahan masakan di Warung didiskon 50% seharian.',
  },
];

export function pickRandomKosEvent(): {
  id: KosDailyEventId;
  title: string;
  description: string;
  waterFetchedCount: number;
  electricityFixed: boolean;
} {
  const picked = KOS_DAILY_EVENTS[Math.floor(Math.random() * KOS_DAILY_EVENTS.length)];
  return {
    ...picked,
    waterFetchedCount: 0,
    electricityFixed: picked.id !== 'listrik-jepret',
  };
}

export function getKosPhaseDurationMs(
  phase: 'kos_morning' | 'kos_afternoon' | 'kos_evening',
  totalDaySeconds: number
): number {
  const clamped = Math.max(45, totalDaySeconds || 120);
  if (phase === 'kos_morning') return Math.round(clamped * 0.25) * 1000;
  if (phase === 'kos_afternoon') return Math.round(clamped * 0.5) * 1000;
  return Math.max(20, Math.round(clamped * 0.25)) * 1000;
}

export function createInitialKosState(
  participants: Participant[],
  totalSlots: number
): KosSessionState {
  const evt = pickRandomKosEvent();
  const now = Date.now();

  const snackNames = [
    'Puding Cokelat',
    'Mie Goreng Jumbo',
    'Ayam Ungkep',
    'Susu Almond',
    'Nasi Goreng Spesial',
  ];

  const fridgeItems = participants.slice(0, Math.min(4, participants.length)).map((p, idx) => ({
    id: `fridge-init-${p.slotNumber}-${now}`,
    ownerSlot: p.slotNumber,
    name: snackNames[idx % snackNames.length],
    hungerRestore: 40,
  }));

  const narratorFeed: KosNarratorEntry[] = [
    {
      id: `nar-init-1-${now}`,
      day: 1,
      speaker: 'Narator',
      text: `Pukul 06.30 di Wisma Melati. Alarm berbunyi bersahut-sahutan dari koridor kamar, mengawali 5 hari penentuan akhir bulan.`,
      timestamp: now,
    },
    {
      id: `nar-init-2-${now}`,
      day: 1,
      speaker: 'Ibu Kos',
      text: `Perhatian anak-anak! Hari ke-1 EVENT: ${evt.title.toUpperCase()} — ${evt.description}`,
      timestamp: now + 1,
    },
  ];

  return {
    dailyEvent: evt,
    isRaining: false,
    laundryOutside: true,
    laundrySavedBySlot: null,
    bathroomOccupants: [],
    bathroomCapacity: 2,
    stoveCount: 1,
    renovationFund: 0,
    renovationTarget: totalSlots * 25000,
    renovationMaterials: 0,
    renovationMaterialsTarget: totalSlots * 2,
    renovationUpgraded: false,
    dailyRentAmount: 25000,
    fridgeItems,
    fridgeThefts: [],
    narratorFeed,
    lastDaySummary: [],
  };
}

export function executeKosAction(
  session: GameSession,
  scenario: Scenario,
  intent: ActionIntent
): { session: GameSession; ok: boolean; error?: string } {
  if (
    session.currentPhase !== 'kos_morning' &&
    session.currentPhase !== 'kos_afternoon' &&
    session.currentPhase !== 'kos_evening'
  ) {
    return { session, ok: false, error: 'Aksi kos tidak tersedia pada fase ini.' };
  }

  if (!session.kosState) {
    return { session, ok: false, error: 'State Wisma Melati belum terinisialisasi.' };
  }

  const actorIndex = session.participants.findIndex(
    (p) => p.slotNumber === intent.slotNumber
  );
  if (actorIndex === -1) {
    return { session, ok: false, error: 'Penghuni tidak ditemukan.' };
  }

  const participants: Participant[] = session.participants.map((p) => ({
    ...p,
    kos: p.kos
      ? {
          ...p.kos,
          paidRentDays: [...p.kos.paidRentDays],
          sleptAtPosRondaDays: [...p.kos.sleptAtPosRondaDays],
        }
      : undefined,
    actionHistory: [...p.actionHistory],
  }));

  const actor = participants[actorIndex];
  if (!actor.kos) {
    return { session, ok: false, error: 'Data penghuni tidak valid.' };
  }

  if (intent.isCriticalToken && actor.tokensRemaining <= 0) {
    return {
      session,
      ok: false,
      error: 'Token Option Khusus hari ini sudah habis (maks. 3 per hari).',
    };
  }

  const kosState: KosSessionState = {
    ...session.kosState,
    dailyEvent: { ...session.kosState.dailyEvent },
    bathroomOccupants: [...session.kosState.bathroomOccupants],
    fridgeItems: [...session.kosState.fridgeItems],
    fridgeThefts: [...session.kosState.fridgeThefts],
    narratorFeed: [...session.kosState.narratorFeed],
    lastDaySummary: [...session.kosState.lastDaySummary],
  };

  let pendingInteractions: PendingInteraction[] = session.pendingInteractions.map((i) => ({
    ...i,
  }));

  const day = session.currentRound;
  const now = Date.now();
  const currentLoc = actor.currentLocation;
  const newEvents: GameEvent[] = [];
  const newChats: ChatMessage[] = [];

  const locName = (locId: string) =>
    scenario.locations.find((l) => l.id === locId)?.name || locId;

  const getWitnessesAt = (locId: string, extra: number[] = []): number[] => {
    const atLoc = participants
      .filter((p) => p.currentLocation === locId)
      .map((p) => p.slotNumber);
    return Array.from(new Set([...atLoc, ...extra]));
  };

  const pushNarrator = (speaker: 'Narator' | 'Ibu Kos', text: string) => {
    kosState.narratorFeed = [
      ...kosState.narratorFeed.slice(-24),
      {
        id: `nar-${day}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        day,
        speaker,
        text,
        timestamp: now,
      },
    ];
  };

  const checkRenovationUpgrade = () => {
    if (
      !kosState.renovationUpgraded &&
      kosState.renovationFund >= kosState.renovationTarget &&
      kosState.renovationMaterials >= kosState.renovationMaterialsTarget
    ) {
      kosState.renovationUpgraded = true;
      kosState.bathroomCapacity = 3;
      kosState.stoveCount = 2;
      pushNarrator(
        'Ibu Kos',
        'Luar biasa! Kas patungan dan material renovasi lunas! Kamar Mandi ke-3 dan Kompor ke-2 resmi dipasang di Wisma Melati!'
      );
      newChats.push({
        id: `msg-upg-${day}-${now}`,
        round: day,
        senderSlot: 0,
        senderLabel: 'Ibu Kos',
        content: 'Renovasi selesai! Kamar mandi sekarang muat 3 orang dan dapur punya 2 kompor!',
        timestamp: now,
      });
    }
  };

  if (intent.isCriticalToken) {
    actor.tokensRemaining = Math.max(0, actor.tokensRemaining - 1);
  }

  let isSuccess = true;
  let outcomeText = '';
  let visibleTo: number[] = [actor.slotNumber];
  let eventLoc = currentLoc;

  switch (intent.actionType) {
    case 'move': {
      const destConfig = scenario.locations.find((l) => l.id === intent.targetLocation);
      if (!destConfig || destConfig.id === currentLoc) {
        isSuccess = false;
        outcomeText = `Player ${actor.slotNumber} tetap berada di ${locName(currentLoc)}.`;
      } else {
        // Leave bathroom occupant list if leaving kamar-mandi
        if (currentLoc === 'kamar-mandi') {
          kosState.bathroomOccupants = kosState.bathroomOccupants.filter(
            (s) => s !== actor.slotNumber
          );
        }
        const oldWitnesses = getWitnessesAt(currentLoc, [actor.slotNumber]);
        actor.currentLocation = destConfig.id;
        eventLoc = destConfig.id;
        const newWitnesses = getWitnessesAt(destConfig.id, [actor.slotNumber]);
        visibleTo = Array.from(new Set([...oldWitnesses, ...newWitnesses]));
        outcomeText = `Player ${actor.slotNumber} menuju ${destConfig.name}.`;
      }
      break;
    }

    case 'kos_chat': {
      const text = (intent.messageText || '').trim();
      if (!text) return { session, ok: false, error: 'Dialog tidak boleh kosong.' };
      visibleTo = participants.map((p) => p.slotNumber); // Free flowing kos chat!
      outcomeText = `Player ${actor.slotNumber} berkata di ${locName(currentLoc)}: "${text}"`;
      newChats.push({
        id: `msg-kos-${day}-${actor.slotNumber}-${now}`,
        round: day,
        senderSlot: actor.slotNumber,
        senderLabel: `Player ${actor.slotNumber}`,
        locationId: currentLoc,
        content: text,
        timestamp: now,
      });
      break;
    }

    case 'private_whisper': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      const text = (intent.messageText || '').trim();
      if (!target || !text) {
        return { session, ok: false, error: 'Target atau pesan bisikan tidak valid.' };
      }
      visibleTo = [actor.slotNumber, target.slotNumber];
      outcomeText = `Player ${actor.slotNumber} berbisik kepada Player ${target.slotNumber}.`;
      newChats.push({
        id: `msg-kwhisp-${day}-${actor.slotNumber}-${now}`,
        round: day,
        senderSlot: actor.slotNumber,
        senderLabel: `Player ${actor.slotNumber}`,
        locationId: currentLoc,
        recipientSlot: target.slotNumber,
        content: text,
        timestamp: now,
      });
      if (target.type === 'human') {
        pendingInteractions.push({
          id: `int-kwhisp-${day}-${actor.slotNumber}-${now}`,
          round: day,
          type: 'private_whisper',
          fromSlot: actor.slotNumber,
          toSlot: target.slotNumber,
          locationId: currentLoc,
          message: text,
          createdAt: now,
          resolved: false,
        });
      }
      break;
    }

    case 'take_bath': {
      if (currentLoc !== 'kamar-mandi') {
        return { session, ok: false, error: 'Harus berada di Kamar Mandi.' };
      }
      if (
        kosState.dailyEvent.id === 'air-mati' &&
        kosState.dailyEvent.waterFetchedCount < 2
      ) {
        return {
          session,
          ok: false,
          error: `Air mati! Butuh ${2 - kosState.dailyEvent.waterFetchedCount}x timba air lagi dari Zona Kerja.`,
        };
      }
      if (
        !kosState.bathroomOccupants.includes(actor.slotNumber) &&
        kosState.bathroomOccupants.length >= kosState.bathroomCapacity
      ) {
        return {
          session,
          ok: false,
          error: `Semua kamar mandi penuh (${kosState.bathroomOccupants.length}/${kosState.bathroomCapacity})! Coba gedor pintu atau antre sebentar.`,
        };
      }
      if (!kosState.bathroomOccupants.includes(actor.slotNumber)) {
        kosState.bathroomOccupants.push(actor.slotNumber);
      }
      actor.kos.isFresh = true;
      actor.kos.smellsBad = false;
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} berhasil mandi dan mendapat efek Segar (+25% bayaran kerja).`;
      pushNarrator(
        'Narator',
        `Player ${actor.slotNumber} keluar dari bilik kamar mandi dengan wajah segar di tengah antrean pagi.`
      );
      break;
    }

    case 'knock_bathroom': {
      if (currentLoc !== 'kamar-mandi') {
        return { session, ok: false, error: 'Harus berada di Kamar Mandi.' };
      }
      const occupants = kosState.bathroomOccupants.filter((s) => s !== actor.slotNumber);
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} menggedor pintu Kamar Mandi!`;
      newChats.push({
        id: `msg-knock-${day}-${actor.slotNumber}-${now}`,
        round: day,
        senderSlot: actor.slotNumber,
        senderLabel: `Player ${actor.slotNumber}`,
        locationId: currentLoc,
        content: `Woy yang di dalam kamar mandi buruan dikit dong, masih panjang antreannya!`,
        timestamp: now,
      });
      occupants.forEach((occ) => {
        const occObj = participants.find((p) => p.slotNumber === occ);
        if (occObj?.type === 'human') {
          pendingInteractions.push({
            id: `int-knock-${day}-${actor.slotNumber}-${occ}-${now}`,
            round: day,
            type: 'bathroom_knock',
            fromSlot: actor.slotNumber,
            toSlot: occ,
            locationId: currentLoc,
            createdAt: now,
            resolved: false,
          });
        }
      });
      break;
    }

    case 'tidy_room': {
      if (currentLoc !== 'kamar') {
        return { session, ok: false, error: 'Harus berada di Kamar Penghuni.' };
      }
      actor.kos.roomTidy = true;
      actor.kos.energy = Math.max(0, actor.kos.energy - 8);
      visibleTo = [actor.slotNumber];
      outcomeText = `Kamu merapikan tempat tidur dan menyapu sudut kamar.`;
      break;
    }

    case 'buy_groceries': {
      if (currentLoc !== 'warung') {
        return { session, ok: false, error: 'Harus berada di Warung Mbak Yanti.' };
      }
      const price = kosState.dailyEvent.id === 'promo-warung' ? 4000 : 8000;
      if (actor.kos.money < price) {
        return { session, ok: false, error: `Uang tidak cukup (butuh Rp ${price.toLocaleString('id-ID')}).` };
      }
      actor.kos.money -= price;
      actor.kos.rawFood += 1;
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} membeli 1 paket bahan masakan di Warung Mbak Yanti seharga Rp ${price.toLocaleString('id-ID')}.`;
      break;
    }

    case 'buy_electric_token': {
      if (currentLoc !== 'warung') {
        return { session, ok: false, error: 'Harus berada di Warung Mbak Yanti.' };
      }
      const price = 12000;
      if (actor.kos.money < price) {
        return { session, ok: false, error: 'Uang tidak cukup (butuh Rp 12.000).' };
      }
      actor.kos.money -= price;
      actor.kos.hasElectricToken = true;
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} membeli Token Listrik di Warung Mbak Yanti.`;
      break;
    }

    case 'cook_meal': {
      if (currentLoc !== 'dapur') {
        return { session, ok: false, error: 'Harus berada di Dapur.' };
      }
      if (actor.kos.rawFood <= 0) {
        return { session, ok: false, error: 'Kamu belum punya bahan masakan. Beli dulu di Warung.' };
      }
      actor.kos.rawFood -= 1;
      actor.kos.cookedMeals += 1;
      actor.kos.energy = Math.max(0, actor.kos.energy - 8);
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} memasak 1 porsi makanan hangat di Dapur.`;
      break;
    }

    case 'eat_own_meal': {
      if (actor.kos.cookedMeals <= 0) {
        return { session, ok: false, error: 'Kamu tidak punya makanan matang siap santap.' };
      }
      actor.kos.cookedMeals -= 1;
      actor.hunger = Math.min(100, actor.hunger + 45);
      actor.kos.energy = Math.min(100, actor.kos.energy + 15);
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} menyantap makanan hangat (+45% Kenyang).`;
      break;
    }

    case 'store_in_fridge': {
      if (currentLoc !== 'dapur') {
        return { session, ok: false, error: 'Harus berada di Dapur.' };
      }
      if (actor.kos.cookedMeals <= 0) {
        return { session, ok: false, error: 'Tidak ada makanan matang untuk disimpan.' };
      }
      actor.kos.cookedMeals -= 1;
      const itemName = `Bekal Spesial P${actor.slotNumber}`;
      kosState.fridgeItems.push({
        id: `fridge-${day}-${actor.slotNumber}-${now}`,
        ownerSlot: actor.slotNumber,
        name: itemName,
        hungerRestore: 45,
      });
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} menyimpan "${itemName}" ke dalam Kulkas Bersama.`;
      break;
    }

    case 'work_parttime': {
      if (currentLoc !== 'zona-kerja') {
        return { session, ok: false, error: 'Harus berada di Zona Kerja Part-Time.' };
      }
      const job = intent.jobType || 'courier';
      if (actor.kos.energy < 15 || actor.hunger < 15) {
        return {
          session,
          ok: false,
          error: 'Energi atau perutmu terlalu kosong untuk bekerja! Makan atau istirahat dulu.',
        };
      }

      let basePay = 18000;
      let hungerCost = 18;
      let energyCost = 18;
      let jobDesc = 'Kerja Pasar';

      if (job === 'courier') {
        basePay = 22000;
        hungerCost = 24;
        energyCost = 24;
        jobDesc = 'Kurir Paket';
      } else if (job === 'fishing') {
        const rare = Math.random() < 0.3;
        basePay = rare ? 28000 : 15000;
        hungerCost = 12;
        energyCost = 12;
        jobDesc = rare ? 'Pemancing (Dapat Ikan Langka!)' : 'Pemancing';
      } else if (job === 'market') {
        basePay = 17000;
        actor.kos.rawFood += 1;
        jobDesc = 'Kerja Pasar (+1 Bahan Sayur)';
      } else if (job === 'handyman') {
        basePay = 14000;
        kosState.renovationMaterials += 1;
        jobDesc = `Tukang Renovasi (+1 Material Kos: ${kosState.renovationMaterials}/${kosState.renovationMaterialsTarget})`;
        checkRenovationUpgrade();
      }

      let multiplier = 1;
      if (kosState.dailyEvent.id === 'bonus-lembur') multiplier *= 2;
      if (actor.kos.isFresh) multiplier += 0.25;
      if (actor.kos.smellsBad) multiplier -= 0.25;

      const earned = Math.round((basePay * Math.max(0.5, multiplier)) / 500) * 500;
      actor.kos.money += earned;
      actor.hunger = Math.max(0, actor.hunger - hungerCost);
      actor.kos.energy = Math.max(0, actor.kos.energy - energyCost);

      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} bekerja sebagai ${jobDesc} dan menghasilkan Rp ${earned.toLocaleString('id-ID')}.`;
      break;
    }

    case 'work_overtime': {
      // 1 Token Special Action
      if (currentLoc !== 'zona-kerja') {
        return { session, ok: false, error: 'Harus berada di Zona Kerja.' };
      }
      if (actor.kos.energy < 25 || actor.hunger < 25) {
        return { session, ok: false, error: 'Energi atau perut tidak kuat untuk Lembur Ekspres.' };
      }
      const mult = kosState.dailyEvent.id === 'bonus-lembur' ? 2 : 1;
      const earned = 36000 * mult;
      actor.kos.money += earned;
      actor.hunger = Math.max(0, actor.hunger - 35);
      actor.kos.energy = Math.max(0, actor.kos.energy - 35);
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} mengambil Lembur Ekspres berisiko tinggi dan meraih Rp ${earned.toLocaleString('id-ID')}!`;
      break;
    }

    case 'fetch_water': {
      if (currentLoc !== 'zona-kerja' && currentLoc !== 'warung') {
        return { session, ok: false, error: 'Harus ke area luar (Zona Kerja / Warung) untuk menimba air.' };
      }
      if (kosState.dailyEvent.id !== 'air-mati' || kosState.dailyEvent.waterFetchedCount >= 2) {
        return { session, ok: false, error: 'Keran kos sudah normal.' };
      }
      kosState.dailyEvent.waterFetchedCount += 1;
      actor.kos.energy = Math.max(0, actor.kos.energy - 12);
      visibleTo = participants.map((p) => p.slotNumber);
      outcomeText = `Player ${actor.slotNumber} menggotong ember air dari sumur luar (${kosState.dailyEvent.waterFetchedCount}/2)!`;
      if (kosState.dailyEvent.waterFetchedCount >= 2) {
        pushNarrator('Ibu Kos', 'Air kosan sudah mengalir kembali! Terima kasih yang sudah menimba air!');
      }
      break;
    }

    case 'install_token': {
      if (currentLoc !== 'teras') {
        return { session, ok: false, error: 'Pasang token listrik di Teras & Kas.' };
      }
      if (!actor.kos.hasElectricToken) {
        return { session, ok: false, error: 'Beli Token Listrik dulu di Warung Mbak Yanti.' };
      }
      actor.kos.hasElectricToken = false;
      kosState.dailyEvent.electricityFixed = true;
      visibleTo = participants.map((p) => p.slotNumber);
      outcomeText = `Player ${actor.slotNumber} memasang Token Listrik baru! Lampu kos menyala terang kembali.`;
      pushNarrator('Narator', `Lampu Wisma Melati menyala lagi berkat Player ${actor.slotNumber}.`);
      break;
    }

    case 'lift_laundry': {
      if (currentLoc !== 'teras') {
        return { session, ok: false, error: 'Angkat jemuran harus berada di Teras.' };
      }
      if (!kosState.laundryOutside) {
        return { session, ok: false, error: 'Jemuran sudah aman terangkat.' };
      }
      kosState.laundryOutside = false;
      kosState.laundrySavedBySlot = actor.slotNumber;
      visibleTo = participants.map((p) => p.slotNumber);
      outcomeText = `Player ${actor.slotNumber} sigap mengangkat jemuran seluruh penghuni sebelum keburu basah!`;
      pushNarrator(
        'Narator',
        `Aksi heroik! Player ${actor.slotNumber} menyelamatkan seluruh jemuran anak kos dari hujan.`
      );
      break;
    }

    case 'pay_rent': {
      if (currentLoc !== 'teras') {
        return { session, ok: false, error: 'Setor sewa harian di Teras & Kas.' };
      }
      if (actor.kos.paidRentDays.includes(day)) {
        return { session, ok: false, error: `Sewa Hari ${day} sudah lunas.` };
      }
      const discount =
        kosState.dailyEvent.id === 'razia-ibu-kos' && actor.kos.roomTidy ? 10000 : 0;
      const due = Math.max(5000, kosState.dailyRentAmount - discount);
      if (actor.kos.money < due) {
        return {
          session,
          ok: false,
          error: `Uang belum cukup untuk sewa hari ini (butuh Rp ${due.toLocaleString('id-ID')}).`,
        };
      }
      actor.kos.money -= due;
      actor.kos.paidRentDays.push(day);
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} melunasi sewa Hari ${day} (Rp ${due.toLocaleString('id-ID')}).`;
      break;
    }

    case 'donate_renovation': {
      if (currentLoc !== 'teras') {
        return { session, ok: false, error: 'Masukkan uang patungan ke kotak kas di Teras.' };
      }
      const amt = 10000;
      if (actor.kos.money < amt) {
        return { session, ok: false, error: 'Saldo kurang dari Rp 10.000.' };
      }
      actor.kos.money -= amt;
      actor.kos.totalContributedRenovation += amt;
      kosState.renovationFund += amt;
      visibleTo = participants.map((p) => p.slotNumber);
      outcomeText = `Player ${actor.slotNumber} menyumbang Rp 10.000 ke Kas Renovasi (${kosState.renovationFund.toLocaleString('id-ID')}/${kosState.renovationTarget.toLocaleString('id-ID')}).`;
      checkRenovationUpgrade();
      break;
    }

    case 'send_loan': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      const loanAmt = 10000;
      if (!target || target.slotNumber === actor.slotNumber || !target.kos) {
        return { session, ok: false, error: 'Target tidak valid.' };
      }
      if (actor.kos.money < loanAmt) {
        return { session, ok: false, error: 'Uangmu kurang dari Rp 10.000 untuk membantu teman.' };
      }
      actor.kos.money -= loanAmt;
      target.kos.money += loanAmt;
      visibleTo = [actor.slotNumber, target.slotNumber];
      outcomeText = `Player ${actor.slotNumber} meminjamkan Rp 10.000 kepada Player ${target.slotNumber}.`;
      newChats.push({
        id: `msg-loan-${day}-${actor.slotNumber}-${now}`,
        round: day,
        senderSlot: actor.slotNumber,
        senderLabel: `Player ${actor.slotNumber}`,
        content: `Nih Player ${target.slotNumber}, pakai dulu Rp 10.000 buat nutupin keperluan hari ini.`,
        timestamp: now,
      });
      break;
    }

    case 'steal_fridge': {
      // 1 Token Special Action
      if (currentLoc !== 'dapur') {
        return { session, ok: false, error: 'Harus berada di Dapur & Kulkas Bersama.' };
      }
      const othersFoodIdx = kosState.fridgeItems.findIndex(
        (item) => item.ownerSlot !== actor.slotNumber
      );
      if (othersFoodIdx === -1) {
        return {
          session,
          ok: false,
          error: 'Kulkas sedang tidak punya stok milik penghuni lain.',
        };
      }
      const stolen = kosState.fridgeItems.splice(othersFoodIdx, 1)[0];
      actor.hunger = Math.min(100, actor.hunger + stolen.hungerRestore);
      const witnesses = getWitnessesAt('dapur').filter((s) => s !== actor.slotNumber);

      kosState.fridgeThefts.push({
        id: `theft-${day}-${actor.slotNumber}-${now}`,
        day,
        thiefSlot: actor.slotNumber,
        victimSlot: stolen.ownerSlot,
        itemName: stolen.name,
        resolved: false,
        witnessSlots: witnesses,
      });

      visibleTo = witnesses.length > 0 ? [actor.slotNumber, ...witnesses] : [actor.slotNumber];
      outcomeText =
        witnesses.length > 0
          ? `Player ${actor.slotNumber} tertangkap mata oleh ${witnesses
              .map((w) => `Player ${w}`)
              .join(', ')} saat diam-diam memakan "${stolen.name}" milik Player ${stolen.ownerSlot} dari Kulkas!`
          : `Kamu diam-diam melahap "${stolen.name}" milik Player ${stolen.ownerSlot} dari Kulkas Bersama (+${stolen.hungerRestore}% Kenyang).`;

      pushNarrator(
        'Narator',
        witnesses.length > 0
          ? `Terdengar keributan kecil di Dapur: Player ${actor.slotNumber} kepergok melahap isi kulkas milik Player ${stolen.ownerSlot}!`
          : `Pintu kulkas berdecit pelan di dapur. Ada sebungkus makanan yang mendadak berkurang...`
      );

      // Notify victim immediately so drama confrontation starts!
      const victim = participants.find((p) => p.slotNumber === stolen.ownerSlot);
      if (victim?.type === 'human') {
        pendingInteractions.push({
          id: `int-theft-${day}-${actor.slotNumber}-${now}`,
          round: day,
          type: 'fridge_theft_confrontation',
          fromSlot: actor.slotNumber,
          toSlot: victim.slotNumber,
          locationId: 'dapur',
          itemName: stolen.name,
          message:
            witnesses.length > 0
              ? `Saksi melihat Player ${actor.slotNumber} memakan ${stolen.name} milikmu!`
              : `Stok ${stolen.name} milikmu di Kulkas hilang! Kecurigaan mengarah ke Player ${actor.slotNumber}.`,
          createdAt: now,
          resolved: false,
        });
      }
      break;
    }

    case 'steal_room_cash': {
      // 1 Token Special Action
      if (currentLoc !== 'kamar') {
        return { session, ok: false, error: 'Harus berada di area Kamar Penghuni.' };
      }
      const candidates = participants.filter(
        (p) =>
          p.slotNumber !== actor.slotNumber &&
          p.currentLocation !== 'kamar' &&
          (p.kos?.money || 0) >= 12000
      );
      if (candidates.length === 0) {
        return {
          session,
          ok: false,
          error: 'Semua kamar sedang dijaga penghuninya atau tidak ada receh tersisa.',
        };
      }
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const caught = Math.random() < 0.35;
      if (caught) {
        actor.kos.money = Math.max(0, actor.kos.money - 15000);
        visibleTo = participants.map((p) => p.slotNumber);
        outcomeText = `Apes! Player ${actor.slotNumber} kepergok Ibu Kos saat mencoba menggeledah kamar kosong dan kena denda Rp 15.000!`;
        pushNarrator(
          'Ibu Kos',
          `Heh Player ${actor.slotNumber}! Mau ngapain di kamar orang?! Ibu denda Rp 15.000 buat kas kos!`
        );
        kosState.renovationFund += 15000;
        checkRenovationUpgrade();
      } else {
        const stolenAmt = 14000;
        target.kos!.money -= stolenAmt;
        actor.kos.money += stolenAmt;
        visibleTo = [actor.slotNumber];
        outcomeText = `Kamu diam-diam mengambil recehan Rp ${stolenAmt.toLocaleString('id-ID')} dari meja kamar Player ${target.slotNumber}.`;
      }
      break;
    }

    case 'offer_catering': {
      // 1 Token Special Action
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      if (!target || target.slotNumber === actor.slotNumber || actor.kos.cookedMeals <= 0) {
        return {
          session,
          ok: false,
          error: 'Butuh 1 makanan matang & target valid untuk menawarkan katering.',
        };
      }
      if (target.type === 'bot') {
        // Bot auto evaluates offer
        if (target.hunger < 75 && target.kos && target.kos.money >= 12000) {
          actor.kos.cookedMeals -= 1;
          actor.kos.money += 12000;
          target.kos.money -= 12000;
          target.hunger = Math.min(100, target.hunger + 45);
          visibleTo = [actor.slotNumber, target.slotNumber];
          outcomeText = `Player ${target.slotNumber} langsung membeli kateringmu seharga Rp 12.000!`;
          newChats.push({
            id: `msg-catb-${day}-${target.slotNumber}-${now}`,
            round: day,
            senderSlot: target.slotNumber,
            senderLabel: `Player ${target.slotNumber}`,
            content: `Mantap, kebetulan lagi lapar banget! Nih Rp 12.000 buat makanannya.`,
            timestamp: now,
          });
        } else {
          visibleTo = [actor.slotNumber, target.slotNumber];
          outcomeText = `Player ${target.slotNumber} sedang tidak berminat membeli katering sekarang.`;
        }
      } else {
        pendingInteractions.push({
          id: `int-cat-${day}-${actor.slotNumber}-${target.slotNumber}-${now}`,
          round: day,
          type: 'catering_offer',
          fromSlot: actor.slotNumber,
          toSlot: target.slotNumber,
          locationId: currentLoc,
          amount: 12000,
          createdAt: now,
          resolved: false,
        });
        visibleTo = [actor.slotNumber, target.slotNumber];
        outcomeText = `Kamu menawarkan paket katering (Rp 12.000) kepada Player ${target.slotNumber}.`;
      }
      break;
    }

    case 'respond_catering': {
      const pi = pendingInteractions.find((x) => x.id === intent.interactionId);
      if (!pi) return { session, ok: false, error: 'Penawaran tidak ditemukan.' };
      const seller = participants.find((p) => p.slotNumber === pi.fromSlot);
      pi.resolved = true;

      if (intent.cateringChoice === 'reject' || !seller?.kos || seller.kos.cookedMeals <= 0) {
        visibleTo = [actor.slotNumber, pi.fromSlot];
        outcomeText = `Player ${actor.slotNumber} menolak tawaran katering.`;
      } else if (intent.cateringChoice === 'buy_cash') {
        const price = pi.amount || 12000;
        if (actor.kos.money < price) {
          return { session, ok: false, error: 'Uang tidak cukup untuk bayar tunai.' };
        }
        actor.kos.money -= price;
        seller.kos.money += price;
        seller.kos.cookedMeals -= 1;
        actor.hunger = Math.min(100, actor.hunger + 45);
        visibleTo = [actor.slotNumber, seller.slotNumber];
        outcomeText = `Player ${actor.slotNumber} membeli katering dari Player ${seller.slotNumber} (Rp ${price.toLocaleString('id-ID')}).`;
      } else {
        // debt_chore
        seller.kos.cookedMeals -= 1;
        actor.hunger = Math.min(100, actor.hunger + 45);
        actor.kos.owesChoresToSlot = seller.slotNumber;
        visibleTo = [actor.slotNumber, seller.slotNumber];
        outcomeText = `Player ${actor.slotNumber} mengambil katering secara utang dengan janji membantu pekerjaan Player ${seller.slotNumber}!`;
      }
      break;
    }

    case 'resolve_theft': {
      const pi = pendingInteractions.find((x) => x.id === intent.interactionId);
      if (!pi) return { session, ok: false, error: 'Interaksi tidak ditemukan.' };
      const thief = participants.find((p) => p.slotNumber === pi.fromSlot);
      pi.resolved = true;

      if (thief?.kos) {
        if (intent.theftResolution === 'fine_cash') {
          const fine = Math.min(thief.kos.money, 15000);
          thief.kos.money -= fine;
          actor.kos.money += fine;
          outcomeText = `Player ${actor.slotNumber} menuntut ganti rugi Rp ${fine.toLocaleString('id-ID')} kepada Player ${thief.slotNumber} karena kasus kulkas!`;
        } else if (intent.theftResolution === 'wash_dishes') {
          thief.kos.owesChoresToSlot = actor.slotNumber;
          thief.kos.energy = Math.max(0, thief.kos.energy - 15);
          outcomeText = `Player ${thief.slotNumber} dihukum mencuci piring & merapikan dapur sebagai ganti rugi ke Player ${actor.slotNumber}.`;
        } else {
          outcomeText = `Player ${actor.slotNumber} memilih memaafkan Player ${thief.slotNumber} demi kedamaian kosan.`;
        }
        visibleTo = participants.map((p) => p.slotNumber);
      }
      break;
    }

    case 'dismiss_interaction': {
      if (intent.interactionId) {
        pendingInteractions = pendingInteractions.map((pi) =>
          pi.id === intent.interactionId ? { ...pi, resolved: true } : pi
        );
      }
      return { session: { ...session, pendingInteractions }, ok: true };
    }

    case 'kos_narrator': {
      const text = (intent.messageText || '').trim();
      if (!text) return { session, ok: true };
      pushNarrator('Narator', text);
      newChats.push({
        id: `msg-knar-${day}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        round: day,
        senderSlot: -1,
        senderLabel: 'Narator',
        content: text,
        timestamp: now,
      });
      return {
        ok: true,
        session: {
          ...session,
          kosState,
          chatMessages: [...session.chatMessages, ...newChats],
        },
      };
    }

    case 'wait':
    default: {
      visibleTo = [actor.slotNumber];
      outcomeText = `Player ${actor.slotNumber} santai mengamati suasana di ${locName(currentLoc)}.`;
      break;
    }
  }

  actor.lastActionAt = now;
  actor.actionHistory.push({
    round: day,
    actionLabel: intent.actionLabel,
    targetSlot: intent.targetSlot,
    reason: intent.aiReasoning,
    success: isSuccess,
  });

  newEvents.push({
    id: `evt-k-${day}-p${actor.slotNumber}-${now}-${Math.random().toString(36).slice(2, 6)}`,
    round: day,
    phase: session.currentPhase,
    actorSlot: actor.slotNumber,
    actionType: intent.actionType,
    outcomeText,
    isSuccess,
    location: eventLoc,
    visibleTo,
    timestamp: now,
  });

  return {
    ok: true,
    session: {
      ...session,
      participants,
      kosState,
      pendingInteractions,
      events: [...session.events, ...newEvents],
      chatMessages: [...session.chatMessages, ...newChats],
    },
  };
}

/**
 * Advances Kos daily phases: kos_morning -> kos_afternoon -> kos_evening -> kos_day_result -> next day
 */
export function advanceKosPhase(
  session: GameSession,
  scenario: Scenario,
  customDayDurationSec: number
): GameSession {
  if (!session.kosState) return session;
  const now = Date.now();
  const day = session.currentRound;
  const kosState: KosSessionState = {
    ...session.kosState,
    dailyEvent: { ...session.kosState.dailyEvent },
    narratorFeed: [...session.kosState.narratorFeed],
    lastDaySummary: [...session.kosState.lastDaySummary],
    bathroomOccupants: [...session.kosState.bathroomOccupants],
  };

  if (session.currentPhase === 'kos_morning') {
    const rainHits = Math.random() < 0.45;
    kosState.isRaining = rainHits;
    kosState.bathroomOccupants = [];

    const afternoonNarText = rainHits
      ? `Siang mulai beranjak dan hujan deras tiba-tiba mengguyur Teras Wisma Melati! Jemuran di luar terancam basah kalau tidak segera diangkat!`
      : `Fase Siang dimulai! Penghuni bersiap menyebar ke luar kos untuk kerja paruh waktu atau mengurus usaha di dapur.`;

    kosState.narratorFeed = [
      ...kosState.narratorFeed.slice(-24),
      {
        id: `nar-aft-${day}-${now}`,
        day,
        speaker: 'Narator',
        text: afternoonNarText,
        timestamp: now,
      },
    ];

    return {
      ...session,
      currentPhase: 'kos_afternoon',
      socialDeadlineAt:
        now + getKosPhaseDurationMs('kos_afternoon', customDayDurationSec),
      readySlots: [],
      kosState,
      chatMessages: [
        ...session.chatMessages,
        {
          id: `msg-aft-${day}-${now}`,
          round: day,
          senderSlot: 0,
          senderLabel: 'Narator',
          content: afternoonNarText,
          timestamp: now,
        },
      ],
    };
  }

  if (session.currentPhase === 'kos_afternoon') {
    const participants = session.participants.map((p) => {
      if (!p.kos) return p;
      const gotSmelly = kosState.isRaining && kosState.laundryOutside;
      return {
        ...p,
        kos: {
          ...p.kos,
          smellsBad: gotSmelly ? true : p.kos.smellsBad,
        },
      };
    });

    const laundryNotice =
      kosState.isRaining && kosState.laundryOutside
        ? `Aduh! Tidak ada yang mengangkat jemuran saat hujan tadi, baju semua penghuni terkena status Bau Apek (-25% bayaran).`
        : `Matahari mulai terbenam. Waktunya pulang ke Teras Wisma Melati untuk setor uang sewa Hari ${day} & patungan renovasi!`;

    kosState.narratorFeed = [
      ...kosState.narratorFeed.slice(-24),
      {
        id: `nar-eve-${day}-${now}`,
        day,
        speaker: 'Ibu Kos',
        text: laundryNotice,
        timestamp: now,
      },
    ];

    return {
      ...session,
      participants,
      currentPhase: 'kos_evening',
      socialDeadlineAt:
        now + getKosPhaseDurationMs('kos_evening', customDayDurationSec),
      readySlots: [],
      kosState,
      chatMessages: [
        ...session.chatMessages,
        {
          id: `msg-eve-${day}-${now}`,
          round: day,
          senderSlot: 0,
          senderLabel: 'Ibu Kos',
          content: laundryNotice,
          timestamp: now,
        },
      ],
    };
  }

  // From kos_evening -> kos_day_result (Night Audit & Bot Auto-Rent)
  const daySummary: string[] = [];
  const updatedParticipants = session.participants.map((p) => {
    if (!p.kos) return p;
    const nextKos = {
      ...p.kos,
      paidRentDays: [...p.kos.paidRentDays],
      sleptAtPosRondaDays: [...p.kos.sleptAtPosRondaDays],
    };
    let currentLoc = p.currentLocation;

    // Bots automatically try to pay rent if they haven't yet and have money
    const discount =
      kosState.dailyEvent.id === 'razia-ibu-kos' && nextKos.roomTidy ? 10000 : 0;
    const due = Math.max(5000, kosState.dailyRentAmount - discount);

    if (p.type === 'bot' && !nextKos.paidRentDays.includes(day)) {
      if (nextKos.money >= due) {
        nextKos.money -= due;
        nextKos.paidRentDays.push(day);
      }
    }

    // Razia penalty if room wasn't tidy
    if (kosState.dailyEvent.id === 'razia-ibu-kos' && !nextKos.roomTidy) {
      nextKos.money = Math.max(0, nextKos.money - 5000);
      daySummary.push(`Player ${p.slotNumber} kena denda Razia Kebersihan Rp 5.000.`);
    }

    const paidToday = nextKos.paidRentDays.includes(day);
    if (!paidToday) {
      nextKos.sleptAtPosRondaDays.push(day);
      currentLoc = 'pos-ronda';
      daySummary.push(
        `Player ${p.slotNumber} belum melunasi sewa Hari ${day} dan terpaksa tidur di Pos Ronda!`
      );
    } else {
      daySummary.push(
        `Player ${p.slotNumber} lunas sewa Hari ${day} (sisa saldo Rp ${nextKos.money.toLocaleString('id-ID')}).`
      );
    }

    // Hunger tick overnight (never kills in Slice of Life, just lowers starting energy if starving)
    const nextHunger = Math.max(0, p.hunger - 18);

    return {
      ...p,
      currentLocation: currentLoc,
      hunger: nextHunger,
      kos: nextKos,
    };
  });

  if (
    kosState.dailyEvent.id === 'listrik-jepret' &&
    !kosState.dailyEvent.electricityFixed
  ) {
    daySummary.unshift(
      'Tidak ada yang beli token listrik hari ini—kosan gelap gulita sepanjang malam!'
    );
  }

  kosState.lastDaySummary = daySummary;
  kosState.narratorFeed = [
    ...kosState.narratorFeed.slice(-24),
    {
      id: `nar-night-${day}-${now}`,
      day,
      speaker: 'Ibu Kos',
      text: `Rekap Malam Hari ${day}: ${
        updatedParticipants.every((p) => p.kos?.paidRentDays.includes(day))
          ? 'Hebat! Semua penghuni lunas sewa hari ini!'
          : 'Ada penghuni yang menunggak dan harus menginap di Pos Ronda malam ini!'
      }`,
      timestamp: now,
    },
  ];

  return {
    ...session,
    participants: updatedParticipants,
    currentPhase: 'kos_day_result',
    socialDeadlineAt: null,
    readySlots: [],
    kosState,
  };
}

export function prepareNextKosDay(
  session: GameSession,
  scenario: Scenario,
  customDayDurationSec: number
): GameSession {
  if (!session.kosState) return session;
  const nextDay = session.currentRound + 1;
  const evt = pickRandomKosEvent();
  const now = Date.now();

  const updatedParticipants = session.participants.map((p) => {
    if (!p.kos) return p;
    const sleptOutside = p.kos.sleptAtPosRondaDays.includes(session.currentRound);
    return {
      ...p,
      currentLocation: 'kamar',
      tokensRemaining: scenario.tokensPerRound,
      kos: {
        ...p.kos,
        energy: sleptOutside ? 65 : 100,
        isFresh: false,
        roomTidy: false,
      },
    };
  });

  const kosState: KosSessionState = {
    ...session.kosState,
    dailyEvent: evt,
    isRaining: false,
    laundryOutside: true,
    laundrySavedBySlot: null,
    bathroomOccupants: [],
    lastDaySummary: [],
    narratorFeed: [
      ...session.kosState.narratorFeed.slice(-20),
      {
        id: `nar-day-${nextDay}-1-${now}`,
        day: nextDay,
        speaker: 'Narator',
        text: `Pagi Hari ke-${nextDay} tiba. Pintu kamar mulai terbuka dan suara keran kembali ramai diperbincangkan.`,
        timestamp: now,
      },
      {
        id: `nar-day-${nextDay}-2-${now}`,
        day: nextDay,
        speaker: 'Ibu Kos',
        text: `Pengumuman Hari ${nextDay}: EVENT ${evt.title.toUpperCase()} — ${evt.description}`,
        timestamp: now + 1,
      },
    ],
  };

  return {
    ...session,
    currentRound: nextDay,
    currentPhase: 'kos_morning',
    socialDeadlineAt: now + getKosPhaseDurationMs('kos_morning', customDayDurationSec),
    participants: updatedParticipants,
    pendingInteractions: [],
    readySlots: [],
    kosState,
    chatMessages: [
      ...session.chatMessages,
      {
        id: `msg-kos-d${nextDay}-${now}`,
        round: nextDay,
        senderSlot: 0,
        senderLabel: 'Ibu Kos',
        content: `Selamat pagi Hari ${nextDay}! Event hari ini: ${evt.title} — ${evt.description}`,
        timestamp: now,
      },
    ],
  };
}
