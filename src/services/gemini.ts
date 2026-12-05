import {
  ActionIntent,
  ActionType,
  CardSuit,
  GameSession,
  Participant,
  PendingInteraction,
  Scenario,
} from '../types/game';
import {
  CARD_SUITS,
  containsForbiddenOath,
  getDistortedSuit,
  randomSuit,
  SUIT_LABELS,
} from '../engine/cards';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

export class GeminiClient {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey.trim();
  }

  public hasKey(): boolean {
    return this.apiKey.length > 10;
  }

  private async callModel(prompt: string, jsonMode = false): Promise<string> {
    if (!this.hasKey()) {
      throw new Error('NO_API_KEY');
    }

    let lastError: any = null;
    for (const model of GEMINI_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        this.apiKey
      )}`;

      const body: Record<string, any> = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.78,
          maxOutputTokens: 380,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      };

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const errText = await res.text();
          lastError = new Error(`Gemini ${model} (${res.status}): ${errText}`);
          if (res.status === 404) continue;
          throw lastError;
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return String(text).trim();
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Gagal memanggil Gemini API');
  }

  /**
   * Answers an incoming PendingInteraction targeting this bot (e.g., someone asked for their symbol).
   */
  public async decideBotInteractionReply(
    bot: Participant,
    interaction: PendingInteraction,
    session: GameSession,
    scenario: Scenario
  ): Promise<ActionIntent | null> {
    const requester = session.participants.find(
      (p) => p.slotNumber === interaction.fromSlot
    );
    if (!requester || requester.isEliminated) return null;

    if (requester.currentLocation !== bot.currentLocation) {
      return {
        slotNumber: bot.slotNumber,
        actionType: 'dismiss_interaction',
        actionLabel: 'Tutup Interaksi',
        isCriticalToken: false,
        interactionId: interaction.id,
      };
    }

    const isJack = session.secretRoleHolders.includes(bot.slotNumber);
    const isEvil = bot.personality?.alignmentCategory === 'evil';

    if (interaction.type === 'ask_symbol') {
      const perceived = bot.isDrunkThisRound
        ? getDistortedSuit(
            requester.currentSuit,
            session.currentRound,
            bot.slotNumber,
            requester.slotNumber
          )
        : requester.currentSuit;

      const shouldLie =
        (isJack && Math.random() < 0.45) ||
        (isEvil && !isJack && Math.random() < 0.3);

      let spokenSuit: CardSuit = perceived;
      if (shouldLie) {
        const fakes = CARD_SUITS.filter((s) => s !== perceived);
        spokenSuit = fakes[Math.floor(Math.random() * fakes.length)];
      }

      return {
        slotNumber: bot.slotNumber,
        actionType: 'tell_symbol',
        actionLabel: 'Beritahu Simbol',
        isCriticalToken: false,
        targetSlot: requester.slotNumber,
        spokenSuit,
        interactionId: interaction.id,
        aiReasoning: shouldLie
          ? `Menjawab pertanyaan Player ${requester.slotNumber} dengan simbol palsu.`
          : `Menjawab pertanyaan Player ${requester.slotNumber} sesuai yang terlihat.`,
      };
    }

    // For tell_symbol or private_whisper, bot can reply with a whisper or ask back
    if (interaction.type === 'private_whisper' && bot.tokensRemaining > 0 && Math.random() < 0.55) {
      const text = await this.generateBotDialogue(
        bot,
        session,
        scenario,
        bot.currentLocation
      );
      return {
        slotNumber: bot.slotNumber,
        actionType: 'private_whisper',
        actionLabel: 'Bisikan Rahasia',
        isCriticalToken: true,
        targetSlot: requester.slotNumber,
        messageText: text,
        interactionId: interaction.id,
        aiReasoning: `Membalas bisikan Player ${requester.slotNumber}.`,
      };
    }

    return {
      slotNumber: bot.slotNumber,
      actionType: 'dismiss_interaction',
      actionLabel: 'Tutup Interaksi',
      isCriticalToken: false,
      interactionId: interaction.id,
    };
  }

  /**
   * Module A: Real-time Bot Decision Engine (called at randomized intervals per bot).
   */
  public async decideBotAction(
    bot: Participant,
    session: GameSession,
    scenario: Scenario
  ): Promise<ActionIntent> {
    const isJack = session.secretRoleHolders.includes(bot.slotNumber);
    const sameLocOthers = session.participants.filter(
      (p) =>
        !p.isEliminated &&
        p.slotNumber !== bot.slotNumber &&
        p.currentLocation === bot.currentLocation
    );
    const unlockedLocs = scenario.locations.filter((l) => !l.isLockedInSocial);

    if (bot.isPoisoned && bot.hasMilk) {
      return {
        slotNumber: bot.slotNumber,
        actionType: 'drink_milk',
        actionLabel: 'Minum Susu Penawar',
        isCriticalToken: false,
        aiReasoning: 'Menetralkan racun dengan Susu yang dibawa.',
      };
    }

    if (this.hasKey()) {
      const knownEvents = session.events
        .filter((e) => e.visibleTo.includes(bot.slotNumber))
        .slice(-6)
        .map((e) => `[R${e.round}] ${e.outcomeText}`);

      const myClaims = bot.receivedClaims
        .filter((c) => c.round === session.currentRound)
        .map((c) => `Player ${c.fromSlot} menyebut simbolmu ${SUIT_LABELS[c.claimedSuit]}`);

      const prompt = `Kamu adalah Player ${bot.slotNumber} dalam game real-time "${scenario.name}".
KEPRIBADIAN RAHASIA:
- MBTI: ${bot.personality?.mbti}, Alignment: ${bot.personality?.alignment}
- Kebiasaan: ${bot.personality?.habits.join('; ')}
- Peran: ${isJack ? 'JACK OF HEARTS (bertahan & singkirkan non-Jack)' : 'Peserta Biasa'}

KONDISI SAAT INI (Real-Time):
- Ronde ${session.currentRound}
- Lokasi: ${bot.currentLocation} (opsi: ${unlockedLocs.map((l) => l.id).join(', ')})
- HP: ${bot.hp}, Hunger: ${bot.hunger}, Racun: ${bot.isPoisoned ? 'YA' : 'TIDAK'}, Susu: ${bot.hasMilk ? 'YA' : 'TIDAK'}
- Sisa Token: ${bot.tokensRemaining}, Stok Makanan: ${session.foodStockRemaining}
- Peserta sekamar: ${sameLocOthers.map((p) => `Player ${p.slotNumber}`).join(', ') || 'Kosong'}
- Info simbol diterima ronde ini: ${myClaims.join('; ') || 'Belum ada'}
- Kejadian terakhir:
${knownEvents.join('\n') || '(Baru dimulai)'}

Pilih 1 actionType dari:
- "move" (targetLocation)
- "inspect_back" (jika sekamar tidak kosong, targetSlot)
- "tell_symbol" (jika sekamar tidak kosong, targetSlot, spokenSuit: spade|heart|diamond|clover)
- "ask_symbol" (jika sekamar tidak kosong, targetSlot)
- "eat_food" (hanya jika di kafetaria & hunger < 75)
- "search_milk" (hanya jika di gudang atau kafetaria)
- "check_monitor" (hanya jika di monitor)
- "public_statement" (1 token jika tokensRemaining > 0, butuh messageText bahasa Indonesia tanpa emoji/sumpah agama)
${isJack && bot.tokensRemaining > 0 && bot.drunkCooldown === 0 ? '- "jack_drunk" (1 token, targetSlot)' : ''}
${isJack && bot.tokensRemaining > 0 && bot.currentLocation === 'kafetaria' && session.foodStockRemaining > 0 ? '- "jack_poison" (1 token)' : ''}
- "wait" (tetap diam mengamati)

Kembalikan JSON valid:
{
  "actionType": "...",
  "targetLocation": "id_atau_null",
  "targetSlot": angka_atau_null,
  "spokenSuit": "spade|heart|diamond|clover|null",
  "messageText": "pesan_singkat_atau_null",
  "reasoning": "alasan singkat 1 kalimat"
}`;

      try {
        const raw = await this.callModel(prompt, true);
        const parsed = JSON.parse(raw);
        const type = parsed.actionType as ActionType;
        const isCritical =
          type === 'public_statement' ||
          type === 'private_whisper' ||
          type === 'jack_drunk' ||
          type === 'jack_poison';

        if (!isCritical || bot.tokensRemaining > 0) {
          const validLoc = unlockedLocs.find((l) => l.id === parsed.targetLocation)?.id;
          const validTarget = sameLocOthers.find(
            (p) => p.slotNumber === Number(parsed.targetSlot)
          )?.slotNumber;

          if (type === 'move' && validLoc && validLoc !== bot.currentLocation) {
            return {
              slotNumber: bot.slotNumber,
              actionType: 'move',
              actionLabel: 'Pindah Ruangan',
              isCriticalToken: false,
              targetLocation: validLoc,
              aiReasoning: parsed.reasoning || 'Berpindah ruangan.',
            };
          }

          if ((type === 'inspect_back' || type === 'ask_symbol') && sameLocOthers.length > 0) {
            return {
              slotNumber: bot.slotNumber,
              actionType: type,
              actionLabel: type === 'inspect_back' ? 'Lihat Punggung' : 'Tanya Simbol Sendiri',
              isCriticalToken: false,
              targetSlot: validTarget || sameLocOthers[0].slotNumber,
              aiReasoning: parsed.reasoning || 'Mengumpulkan info simbol.',
            };
          }

          if (type === 'tell_symbol' && sameLocOthers.length > 0) {
            const tSlot = validTarget || sameLocOthers[0].slotNumber;
            const targetObj = sameLocOthers.find((p) => p.slotNumber === tSlot)!;
            const perceived = bot.isDrunkThisRound
              ? getDistortedSuit(targetObj.currentSuit, session.currentRound, bot.slotNumber, tSlot)
              : targetObj.currentSuit;
            const isEvil = bot.personality?.alignmentCategory === 'evil';
            const spokenSuit: CardSuit = CARD_SUITS.includes(parsed.spokenSuit)
              ? parsed.spokenSuit
              : isJack || isEvil
              ? randomSuit()
              : perceived;

            return {
              slotNumber: bot.slotNumber,
              actionType: 'tell_symbol',
              actionLabel: 'Beritahu Simbol',
              isCriticalToken: false,
              targetSlot: tSlot,
              spokenSuit,
              aiReasoning: parsed.reasoning || 'Menyampaikan simbol kepada rekan.',
            };
          }

          if (
            type === 'public_statement' &&
            bot.tokensRemaining > 0 &&
            parsed.messageText &&
            !containsForbiddenOath(String(parsed.messageText))
          ) {
            return {
              slotNumber: bot.slotNumber,
              actionType: 'public_statement',
              actionLabel: 'Pernyataan Terbuka',
              isCriticalToken: true,
              messageText: String(parsed.messageText).slice(0, 200),
              aiReasoning: parsed.reasoning || 'Memberi komentar di ruangan.',
            };
          }

          if (type === 'jack_drunk' && isJack && bot.tokensRemaining > 0 && bot.drunkCooldown === 0) {
            const allTargets = session.participants.filter(
              (p) => !p.isEliminated && p.slotNumber !== bot.slotNumber
            );
            const tSlot =
              allTargets.find((p) => p.slotNumber === Number(parsed.targetSlot))?.slotNumber ||
              allTargets[0]?.slotNumber;
            if (tSlot) {
              return {
                slotNumber: bot.slotNumber,
                actionType: 'jack_drunk',
                actionLabel: 'Aktifkan Drunk',
                isCriticalToken: true,
                targetSlot: tSlot,
                aiReasoning: parsed.reasoning || 'Mendistorsi penglihatan target.',
              };
            }
          }

          if (
            type === 'jack_poison' &&
            isJack &&
            bot.tokensRemaining > 0 &&
            bot.currentLocation === 'kafetaria' &&
            session.foodStockRemaining > 0
          ) {
            return {
              slotNumber: bot.slotNumber,
              actionType: 'jack_poison',
              actionLabel: 'Oleskan Racun',
              isCriticalToken: true,
              aiReasoning: parsed.reasoning || 'Meracuni makanan di Kafetaria.',
            };
          }
        }
      } catch {
        // Fallback below
      }
    }

    return this.fallbackBotAction(bot, session, sameLocOthers, unlockedLocs);
  }

  private fallbackBotAction(
    bot: Participant,
    session: GameSession,
    sameLocOthers: Participant[],
    unlockedLocs: Scenario['locations']
  ): ActionIntent {
    const isJack = session.secretRoleHolders.includes(bot.slotNumber);
    const isEvil = bot.personality?.alignmentCategory === 'evil';
    const hasReceivedThisRound = bot.receivedClaims.some(
      (c) => c.round === session.currentRound
    );

    if (bot.isPoisoned && !bot.hasMilk && session.milkStockRemaining > 0) {
      if (bot.currentLocation === 'gudang') {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'search_milk',
          actionLabel: 'Cari Susu Penawar',
          isCriticalToken: false,
          aiReasoning: 'Mencari Susu di Gudang karena keracunan.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'gudang',
        aiReasoning: 'Menuju Gudang mencari Susu penawar.',
      };
    }

    if (bot.hunger <= 55 && session.foodStockRemaining > 0) {
      if (bot.currentLocation === 'kafetaria') {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'eat_food',
          actionLabel: 'Makan Jatah Kafetaria',
          isCriticalToken: false,
          aiReasoning: 'Makan karena bar lapar menurun.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'kafetaria',
        aiReasoning: 'Menuju Kafetaria untuk makan.',
      };
    }

    if (isJack && bot.tokensRemaining > 0) {
      if (
        bot.currentLocation === 'kafetaria' &&
        session.foodStockRemaining > 0 &&
        session.poisonedPortionsQueue === 0 &&
        Math.random() < 0.55
      ) {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'jack_poison',
          actionLabel: 'Oleskan Racun',
          isCriticalToken: true,
          aiReasoning: 'Meracuni jatah makanan di Kafetaria.',
        };
      }
      if (bot.drunkCooldown === 0 && Math.random() < 0.4) {
        const targets = session.participants.filter(
          (p) => !p.isEliminated && p.slotNumber !== bot.slotNumber
        );
        if (targets.length > 0) {
          const target = targets[Math.floor(Math.random() * targets.length)];
          return {
            slotNumber: bot.slotNumber,
            actionType: 'jack_drunk',
            actionLabel: 'Aktifkan Drunk',
            isCriticalToken: true,
            targetSlot: target.slotNumber,
            aiReasoning: `Mendistorsi penglihatan Player ${target.slotNumber}.`,
          };
        }
      }
    }

    if (!hasReceivedThisRound && sameLocOthers.length > 0 && Math.random() < 0.55) {
      const target = sameLocOthers[Math.floor(Math.random() * sameLocOthers.length)];
      return {
        slotNumber: bot.slotNumber,
        actionType: 'ask_symbol',
        actionLabel: 'Tanya Simbol Sendiri',
        isCriticalToken: false,
        targetSlot: target.slotNumber,
        aiReasoning: `Bertanya simbol punggung ke Player ${target.slotNumber}.`,
      };
    }

    if (sameLocOthers.length > 0 && Math.random() < 0.45) {
      const target = sameLocOthers[Math.floor(Math.random() * sameLocOthers.length)];
      const perceived = bot.isDrunkThisRound
        ? getDistortedSuit(target.currentSuit, session.currentRound, bot.slotNumber, target.slotNumber)
        : target.currentSuit;
      const shouldLie =
        (isJack && Math.random() < 0.5) ||
        (isEvil && !isJack && Math.random() < 0.3);
      let spokenSuit = perceived;
      if (shouldLie) {
        const others = CARD_SUITS.filter((s) => s !== perceived);
        spokenSuit = others[Math.floor(Math.random() * others.length)];
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'tell_symbol',
        actionLabel: 'Beritahu Simbol',
        isCriticalToken: false,
        targetSlot: target.slotNumber,
        spokenSuit,
        aiReasoning: shouldLie
          ? `Memberikan info palsu ke Player ${target.slotNumber}.`
          : `Memberitahu simbol terlihat ke Player ${target.slotNumber}.`,
      };
    }

    if (sameLocOthers.length === 0 || Math.random() < 0.35) {
      const candidates = unlockedLocs.filter((l) => l.id !== bot.currentLocation);
      const dest =
        candidates[Math.floor(Math.random() * candidates.length)]?.id || 'main-hall';
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: dest,
        aiReasoning: 'Berpindah ruangan untuk mengamati peserta lain.',
      };
    }

    if (bot.tokensRemaining > 0 && Math.random() < 0.25) {
      const line =
        isEvil
          ? 'Ada yang sengaja mondar-mandir mencari makan atau cuma cari alasan?'
          : 'Sebaiknya kita saling cocokkan posisi dan simbol sebelum bilik terbuka.';
      return {
        slotNumber: bot.slotNumber,
        actionType: 'public_statement',
        actionLabel: 'Pernyataan Terbuka',
        isCriticalToken: true,
        messageText: line,
        aiReasoning: 'Melempar pancingan diskusi di ruangan.',
      };
    }

    return {
      slotNumber: bot.slotNumber,
      actionType: 'wait',
      actionLabel: 'Amati Sekitar',
      isCriticalToken: false,
      aiReasoning: 'Tetap diam mengamati pergerakan di ruangan.',
    };
  }

  /**
   * Module B: Natural Bot Dialogue in room chat.
   */
  public async generateBotDialogue(
    bot: Participant,
    session: GameSession,
    scenario: Scenario,
    locationId: string
  ): Promise<string> {
    const isJack = session.secretRoleHolders.includes(bot.slotNumber);
    const recentChat = session.chatMessages
      .filter((m) => m.round === session.currentRound)
      .slice(-6)
      .map((m) => `${m.senderLabel}: ${m.content}`);

    if (this.hasKey()) {
      const prompt = `Kamu berperan sebagai Player ${bot.slotNumber} di game "${scenario.name}".
Aturan:
- Jawab 1-2 kalimat bahasa Indonesia natural seperti manusia, TANPA emoji dan DILARANG bersumpah atas nama agama/Tuhan.
- JANGAN sebut bahwa kamu bot, AI, MBTI, atau alignment.
- Kepribadian: ${bot.personality?.mbti}, ${bot.personality?.alignment}, gaya bicara: ${bot.personality?.speechStyle}.
- Status: ${isJack ? 'Kamu Jack of Hearts, tutupi rapat-rapat.' : 'Kamu peserta biasa.'}
- Lokasi: ${locationId}.

Obrolan terakhir:
${recentChat.join('\n') || '(Baru dimulai)'}

Tulis balasan singkat sebagai Player ${bot.slotNumber}:`;

      try {
        const text = await this.callModel(prompt, false);
        const cleaned = text.replace(/^Player\s*\d+\s*:\s*/i, '').replace(/["']/g, '').trim();
        if (cleaned && !containsForbiddenOath(cleaned)) {
          return cleaned;
        }
      } catch {
        // Fallback below
      }
    }

    const isEvil = bot.personality?.alignmentCategory === 'evil';
    const lines = isEvil
      ? [
          `Jangan terlalu cepat percaya sama yang kelihatan ramah di ruangan ini.`,
          `Aneh juga melihat ada yang cuma diam dari tadi, sedang menyusun apa?`,
          `Kalau yakin bukan Jack, buktikan konsistensimu sebelum bilik soliter dibuka.`,
        ]
      : [
          `Mari saling cek simbol di punggung sebelum waktu fase sosial habis.`,
          `Perhatikan siapa saja yang terlalu sering mampir ke Kafetaria.`,
          `Kalau ada yang memberi simbol janggal, langsung konfirmasi ke orang lain di ruangan ini.`,
        ];
    return lines[(bot.slotNumber + session.currentRound) % lines.length];
  }

  /**
   * Slice-of-Life Kos Mode: Bot Decision + Spontaneous Dialogue + Narrator
   */
  public async decideKosBotAction(
    bot: Participant,
    session: GameSession,
    scenario: Scenario
  ): Promise<ActionIntent> {
    const kos = session.kosState;
    const k = bot.kos;
    if (!kos || !k) {
      return {
        slotNumber: bot.slotNumber,
        actionType: 'wait',
        actionLabel: 'Santai',
        isCriticalToken: false,
      };
    }

    const isEvil = bot.personality?.alignmentCategory === 'evil';
    const day = session.currentRound;
    const paidToday = k.paidRentDays.includes(day);

    // 1. Occasional spontaneous Kos dialogue (40% chance if recent activity happened)
    if (Math.random() < 0.36) {
      const chatLine = await this.generateKosDialogue(bot, session, scenario);
      return {
        slotNumber: bot.slotNumber,
        actionType: 'kos_chat',
        actionLabel: 'Ngobrol di Kos',
        isCriticalToken: false,
        messageText: chatLine,
        aiReasoning: 'Berinteraksi langsung di obrolan penghuni kos.',
      };
    }

    // 2. Rain emergency: good bots rush to teras to lift laundry!
    if (
      kos.isRaining &&
      kos.laundryOutside &&
      !isEvil &&
      Math.random() < 0.65
    ) {
      if (bot.currentLocation === 'teras') {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'lift_laundry',
          actionLabel: 'Angkat Jemuran',
          isCriticalToken: false,
          aiReasoning: 'Menyelamatkan jemuran semua orang dari hujan.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'teras',
        aiReasoning: 'Lari ke teras untuk mengangkat jemuran yang kehujanan.',
      };
    }

    // 3. Air Mati helper
    if (
      kos.dailyEvent.id === 'air-mati' &&
      kos.dailyEvent.waterFetchedCount < 2 &&
      !isEvil &&
      Math.random() < 0.55
    ) {
      if (bot.currentLocation === 'zona-kerja' || bot.currentLocation === 'warung') {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'fetch_water',
          actionLabel: 'Timba Air Sumur',
          isCriticalToken: false,
          aiReasoning: 'Menimba air supaya kamar mandi kos bisa dipakai.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'zona-kerja',
        aiReasoning: 'Keluar kos untuk menimba air.',
      };
    }

    // 4. Morning: take a bath, tidy room if Razia, or eat meal
    if (session.currentPhase === 'kos_morning') {
      if (kos.dailyEvent.id === 'razia-ibu-kos' && !k.roomTidy && Math.random() < 0.7) {
        if (bot.currentLocation === 'kamar') {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'tidy_room',
            actionLabel: 'Rapikan Kamar',
            isCriticalToken: false,
            aiReasoning: 'Merapikan kamar sebelum Razia Ibu Kos.',
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'kamar',
        };
      }

      if (!k.isFresh && Math.random() < 0.65) {
        if (bot.currentLocation === 'kamar-mandi') {
          if (kos.bathroomOccupants.length >= kos.bathroomCapacity) {
            return {
              slotNumber: bot.slotNumber,
              actionType: 'knock_bathroom',
              actionLabel: 'Gedor Kamar Mandi',
              isCriticalToken: false,
              aiReasoning: 'Kamar mandi penuh, gedor pintu antrean.',
            };
          }
          return {
            slotNumber: bot.slotNumber,
            actionType: 'take_bath',
            actionLabel: 'Mandi Pagi',
            isCriticalToken: false,
            aiReasoning: 'Mandi pagi untuk mendapat efek Segar.',
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'kamar-mandi',
        };
      }
    }

    // 5. Hungry -> eat own meal or sneakily steal from fridge (especially evil bots!)
    if (bot.hunger < 45) {
      if (k.cookedMeals > 0) {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'eat_own_meal',
          actionLabel: 'Makan Makanan Sendiri',
          isCriticalToken: false,
        };
      }
      if (
        bot.tokensRemaining > 0 &&
        kos.fridgeItems.some((i) => i.ownerSlot !== bot.slotNumber) &&
        ((isEvil && Math.random() < 0.65) || Math.random() < 0.25)
      ) {
        if (bot.currentLocation === 'dapur') {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'steal_fridge',
            actionLabel: 'Ambil Stok Kulkas',
            isCriticalToken: true,
            aiReasoning: 'Kelaparan dan tergoda mencicipi makanan teman di kulkas.',
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'dapur',
        };
      }
      if (k.rawFood > 0) {
        if (bot.currentLocation === 'dapur') {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'cook_meal',
            actionLabel: 'Masak di Dapur',
            isCriticalToken: false,
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'dapur',
        };
      }
    }

    // 6. Evil bots occasionally try steal_room_cash if desperate
    if (
      isEvil &&
      bot.tokensRemaining > 0 &&
      k.money < 25000 &&
      Math.random() < 0.3
    ) {
      if (bot.currentLocation === 'kamar') {
        return {
          slotNumber: bot.slotNumber,
          actionType: 'steal_room_cash',
          actionLabel: 'Steal Receh Kamar',
          isCriticalToken: true,
          aiReasoning: 'Butuh tambahan cepat untuk bayar sewa.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'kamar',
      };
    }

    // 7. Evening: pay rent & donate to renovation if able
    if (session.currentPhase === 'kos_evening') {
      if (!paidToday && k.money >= 25000) {
        if (bot.currentLocation === 'teras') {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'pay_rent',
            actionLabel: 'Bayar Sewa Harian',
            isCriticalToken: false,
            aiReasoning: 'Melunasi sewa agar tidak tidur di Pos Ronda.',
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'teras',
        };
      }
      if (paidToday && k.money >= 30000 && !isEvil && Math.random() < 0.5) {
        if (bot.currentLocation === 'teras') {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'donate_renovation',
            actionLabel: 'Patungan Renovasi',
            isCriticalToken: false,
            aiReasoning: 'Menyumbang kas patungan renovasi kos.',
          };
        }
        return {
          slotNumber: bot.slotNumber,
          actionType: 'move',
          actionLabel: 'Pindah Ruangan',
          isCriticalToken: false,
          targetLocation: 'teras',
        };
      }
    }

    // 8. Work part-time to earn money
    if (k.energy >= 20 && bot.hunger >= 20 && (!paidToday || k.money < 45000)) {
      if (bot.currentLocation === 'zona-kerja') {
        if (bot.tokensRemaining > 0 && k.energy >= 45 && Math.random() < 0.35) {
          return {
            slotNumber: bot.slotNumber,
            actionType: 'work_overtime',
            actionLabel: 'Lembur Ekspres',
            isCriticalToken: true,
            aiReasoning: 'Kejar uang sewa lewat kerja lembur.',
          };
        }
        const jobs: ('courier' | 'fishing' | 'market' | 'handyman')[] = [
          'courier',
          'fishing',
          'market',
          'handyman',
        ];
        return {
          slotNumber: bot.slotNumber,
          actionType: 'work_parttime',
          actionLabel: 'Kerja Part-Time',
          isCriticalToken: false,
          jobType: jobs[(bot.slotNumber + day) % jobs.length],
          aiReasoning: 'Mencari penghasilan harian untuk sewa dan kas kos.',
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'zona-kerja',
      };
    }

    // Fallback: move toward Teras or chat
    if (bot.currentLocation !== 'teras' && Math.random() < 0.5) {
      return {
        slotNumber: bot.slotNumber,
        actionType: 'move',
        actionLabel: 'Pindah Ruangan',
        isCriticalToken: false,
        targetLocation: 'teras',
      };
    }

    return {
      slotNumber: bot.slotNumber,
      actionType: 'wait',
      actionLabel: 'Santai',
      isCriticalToken: false,
    };
  }

  public async generateKosDialogue(
    bot: Participant,
    session: GameSession,
    scenario: Scenario
  ): Promise<string> {
    const kos = session.kosState;
    const recentChat = session.chatMessages
      .filter((m) => m.round === session.currentRound)
      .slice(-6)
      .map((m) => `${m.senderLabel}: ${m.content}`);

    if (this.hasKey() && kos) {
      const prompt = `Kamu adalah penghuni kos Player ${bot.slotNumber} dalam game Slice of Life komedi "${scenario.name}".
Aturan:
- Bicara 1-2 kalimat bahasa Indonesia kasual ala anak kos (akrab, lucu, natural), TANPA emoji.
- JANGAN pernah menyebut bahwa kamu AI/bot/MBTI.
- Kepribadianmu: ${bot.personality?.mbti}, ${bot.personality?.alignment}, gaya bicara: ${bot.personality?.speechStyle}.
- Kondisi sekarang: Hari ${session.currentRound}/5 (${session.currentPhase}), Event: ${kos.dailyEvent.title}, Hujan: ${kos.isRaining ? 'YA' : 'TIDAK'}, Jemuran di luar: ${kos.laundryOutside ? 'YA' : 'AMAN'}, Kas Renovasi: Rp ${kos.renovationFund}/${kos.renovationTarget}.
- Saldomu: Rp ${bot.kos?.money}, Kamar Mandi terisi: ${kos.bathroomOccupants.length}/${kos.bathroomCapacity}.

Obrolan terakhir di kos:
${recentChat.join('\n') || '(Baru bangun tidur)'}

Tulis satu kalimat dialog spontan sebagai Player ${bot.slotNumber}:`;

      try {
        const text = await this.callModel(prompt, false);
        const cleaned = text.replace(/^Player\s*\d+\s*:\s*/i, '').replace(/["']/g, '').trim();
        if (cleaned) return cleaned;
      } catch {
        // Fallback below
      }
    }

    const isEvil = bot.personality?.alignmentCategory === 'evil';
    if (kos?.isRaining && kos.laundryOutside) {
      return isEvil
        ? 'Lah hujan ya? Untung jemuran gue udah aman... eh kayaknya sih.'
        : 'Woy hujan turun! Siapa yang lagi di kos tolong angkat jemuran di teras!';
    }
    if (kos?.dailyEvent.id === 'air-mati' && kos.dailyEvent.waterFetchedCount < 2) {
      return 'Air kosan mati lagi pagi ini, ayo barengan timba ke sumur biar bisa mandi!';
    }
    if (kos && kos.fridgeThefts.length > 0 && Math.random() < 0.6) {
      return isEvil
        ? 'Jangan nuduh sembarangan dong soal isi kulkas, siapa tahu lupa taruh di mana.'
        : 'Perasaan tadi kulkas masih penuh deh, kok mendadak ada jatah yang berkurang ya?';
    }
    const pool = isEvil
      ? [
          'Harga bahan di warung makin naik, uang sewa aja udah bikin pusing nih.',
          'Kalian patungan duluan aja, duit gue lagi mepet banget tanggal tua gini.',
          'Antrean kamar mandi lama banget, pada ngapain sih di dalam?',
        ]
      : [
          'Semangat kerja part-time hari ini, jangan sampai ada yang tidur di Pos Ronda malam ini!',
          'Kalau ada yang butuh makan atau kurang recehan buat sewa, kabari aja di obrolan ya.',
          'Semoga kas renovasi cepat lunas biar kamar mandi kos nambah jadi tiga!',
        ];
    return pool[(bot.slotNumber + session.currentRound + recentChat.length) % pool.length];
  }

  public async generateKosNarratorLine(
    session: GameSession,
    scenario: Scenario,
    phaseLabel: string
  ): Promise<string> {
    const kos = session.kosState;
    if (!kos) return '';
    const recentEvents = session.events
      .filter((e) => e.round === session.currentRound)
      .slice(-4)
      .map((e) => e.outcomeText);

    if (this.hasKey()) {
      const prompt = `Kamu adalah Narator game Slice of Life komedi "${scenario.name}".
Tulis 1-2 kalimat narasi suasana hangat & hidup dalam bahasa Indonesia (TANPA emoji) tentang kondisi ${phaseLabel} di Wisma Melati pada Hari ke-${session.currentRound}.
Konteks:
- Event hari ini: ${kos.dailyEvent.title}
- Hujan: ${kos.isRaining ? 'Hujan deras' : 'Cerah'}
- Kejadian terbaru: ${recentEvents.join(' | ') || 'Anak kos bersiap beraktivitas.'}
Jangan membocorkan siapa manusia dan siapa bot.`;
      try {
        return await this.callModel(prompt, false);
      } catch {
        // Fallback below
      }
    }

    return `Suasana ${phaseLabel} Hari ke-${session.currentRound} di Wisma Melati berjalan ramai dengan kesibukan para penghuni mengejar tagihan akhir bulan.`;
  }
}
