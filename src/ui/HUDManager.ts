import type { AudioSettings, GamePhase, HUDState } from '../types/game';

export interface HUDCallbacks {
  onStartGame: () => void;
  onResumeGame: () => void;
  onPauseGame: () => void;
  onRestartGame: () => void;
  onAudioSettingsChange: (partial: Partial<AudioSettings>) => void;
  onPointerLockChange: (enabled: boolean) => void;
}

export class HUDManager {
  private readonly container: HTMLElement;
  private readonly callbacks: HUDCallbacks;

  private readonly rootLayer: HTMLDivElement;
  private readonly sniffVignette: HTMLDivElement;
  private readonly hudRoot: HTMLDivElement;

  private readonly heartsBadge: HTMLDivElement;
  private readonly heartEls: HTMLSpanElement[] = [];
  private readonly hiddenPill: HTMLSpanElement;
  private readonly sniffPill: HTMLSpanElement;
  private readonly speedPill: HTMLSpanElement;

  private readonly zoneNameEl: HTMLSpanElement;
  private readonly fpsPill: HTMLSpanElement;
  private readonly pauseBtn: HTMLButtonElement;

  private readonly toastBanner: HTMLDivElement;
  private readonly promptBar: HTMLDivElement;
  private readonly promptKeyEl: HTMLSpanElement;
  private readonly promptTextEl: HTMLSpanElement;
  private readonly promptSubtextEl: HTMLSpanElement;

  private readonly reunionBanner: HTMLDivElement;

  private readonly titleBackdrop: HTMLDivElement;
  private readonly pauseBackdrop: HTMLDivElement;
  private readonly summaryBackdrop: HTMLDivElement;

  // Pause modal controls
  private readonly musicCheckbox: HTMLInputElement;
  private readonly sfxCheckbox: HTMLInputElement;
  private readonly muteCheckbox: HTMLInputElement;
  private readonly volumeSlider: HTMLInputElement;
  private readonly volumeLabelEl: HTMLSpanElement;
  private readonly pointerLockCheckbox: HTMLInputElement;

  // Summary modal stat value elements
  private readonly summaryTimeEl: HTMLSpanElement;
  private readonly summaryHeartsEl: HTMLSpanElement;
  private readonly summaryKindEl: HTMLSpanElement;
  private readonly summaryMeaniesEl: HTMLSpanElement;
  private readonly summaryTreatsEl: HTMLSpanElement;

  private lastPhase: GamePhase | null = null;
  private lastHearts = -1;
  private lastMaxHearts = -1;
  private lastZoneName = '';
  private lastSniffing: boolean | null = null;
  private lastHidden: boolean | null = null;
  private lastSpeedBoost: boolean | null = null;
  private lastToast: string | null = '__init__';
  private lastPromptKey = '__init__';
  private lastFps = -1;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialAudio: AudioSettings,
    initialPointerLock: boolean,
    callbacks: HUDCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.rootLayer = document.createElement('div');
    this.rootLayer.className = 'paws-ui-layer';

    // 1. Sniff Golden Vignette
    this.sniffVignette = document.createElement('div');
    this.sniffVignette.className = 'sniff-vignette';
    this.rootLayer.appendChild(this.sniffVignette);

    // 2. Gameplay HUD
    this.hudRoot = document.createElement('div');
    this.hudRoot.className = 'hud-root';

    const topRow = document.createElement('div');
    topRow.className = 'hud-top-row';

    // Top-left: Hearts + Status pills
    const leftGroup = document.createElement('div');

    this.heartsBadge = document.createElement('div');
    this.heartsBadge.className = 'cozy-card hearts-badge';
    const heartsLabel = document.createElement('span');
    heartsLabel.className = 'zone-label';
    heartsLabel.textContent = 'Courage';
    this.heartsBadge.appendChild(heartsLabel);

    const heartsList = document.createElement('div');
    heartsList.className = 'hearts-list';
    for (let i = 0; i < 3; i++) {
      const heart = document.createElement('span');
      heart.className = 'heart-icon full';
      heart.textContent = '♥';
      this.heartEls.push(heart);
      heartsList.appendChild(heart);
    }
    this.heartsBadge.appendChild(heartsList);
    leftGroup.appendChild(this.heartsBadge);

    const statusPills = document.createElement('div');
    statusPills.className = 'status-pills';

    this.hiddenPill = document.createElement('span');
    this.hiddenPill.className = 'status-pill hidden-pill';
    this.hiddenPill.textContent = 'Hidden in Cover';
    this.hiddenPill.style.display = 'none';
    statusPills.appendChild(this.hiddenPill);

    this.sniffPill = document.createElement('span');
    this.sniffPill.className = 'status-pill sniff-pill';
    this.sniffPill.textContent = 'Sniffing Scent';
    this.sniffPill.style.display = 'none';
    statusPills.appendChild(this.sniffPill);

    this.speedPill = document.createElement('span');
    this.speedPill.className = 'status-pill speed-pill';
    this.speedPill.textContent = 'Fish Dash Boost';
    this.speedPill.style.display = 'none';
    statusPills.appendChild(this.speedPill);

    leftGroup.appendChild(statusPills);
    topRow.appendChild(leftGroup);

    // Top-right: Zone badge + FPS pill + Pause button
    const rightGroup = document.createElement('div');
    rightGroup.className = 'zone-badge-group';

    const zoneBadge = document.createElement('div');
    zoneBadge.className = 'cozy-card zone-badge';
    const zoneLabel = document.createElement('span');
    zoneLabel.className = 'zone-label';
    zoneLabel.textContent = 'Zone';
    this.zoneNameEl = document.createElement('span');
    this.zoneNameEl.className = 'zone-name';
    this.zoneNameEl.textContent = 'Sunlit Backyard';
    zoneBadge.append(zoneLabel, this.zoneNameEl);
    rightGroup.appendChild(zoneBadge);

    this.fpsPill = document.createElement('span');
    this.fpsPill.className = 'status-pill';
    this.fpsPill.textContent = '60 FPS';
    rightGroup.appendChild(this.fpsPill);

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'hud-btn';
    this.pauseBtn.textContent = 'Pause (P)';
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPauseGame();
    });
    rightGroup.appendChild(this.pauseBtn);

    topRow.appendChild(rightGroup);
    this.hudRoot.appendChild(topRow);

    // Bottom row: Toast, Prompt bar, Concise controls strip
    const bottomRow = document.createElement('div');
    bottomRow.className = 'hud-bottom-row';

    this.toastBanner = document.createElement('div');
    this.toastBanner.className = 'toast-banner';
    bottomRow.appendChild(this.toastBanner);

    this.promptBar = document.createElement('div');
    this.promptBar.className = 'prompt-bar';
    this.promptKeyEl = document.createElement('span');
    this.promptKeyEl.className = 'key-badge';
    this.promptKeyEl.textContent = 'F';
    const promptWrap = document.createElement('div');
    promptWrap.className = 'prompt-text-wrap';
    this.promptTextEl = document.createElement('span');
    this.promptTextEl.className = 'prompt-text';
    this.promptSubtextEl = document.createElement('span');
    this.promptSubtextEl.className = 'prompt-subtext';
    promptWrap.append(this.promptTextEl, this.promptSubtextEl);
    this.promptBar.append(this.promptKeyEl, promptWrap);
    bottomRow.appendChild(this.promptBar);

    const hintStrip = document.createElement('div');
    hintStrip.className = 'controls-hint-strip';
    hintStrip.textContent =
      'WASD / Arrows: Move  •  Drag: Orbit  •  Space: Jump  •  C / Ctrl: Crouch  •  E: Meow  •  F: Trust  •  Shift: Sniff  •  Esc / P: Pause';
    bottomRow.appendChild(hintStrip);

    this.hudRoot.appendChild(bottomRow);
    this.rootLayer.appendChild(this.hudRoot);

    // 3. Reunion Banner
    this.reunionBanner = document.createElement('div');
    this.reunionBanner.className = 'reunion-banner';
    const reunionTitle = document.createElement('div');
    reunionTitle.className = 'reunion-banner-title';
    reunionTitle.textContent = 'Mommy!';
    const reunionSub = document.createElement('div');
    reunionSub.className = 'reunion-banner-sub';
    reunionSub.textContent = 'Mochi is safe at last, purring beside Mommy.';
    this.reunionBanner.append(reunionTitle, reunionSub);
    this.rootLayer.appendChild(this.reunionBanner);

    // 4. Title Screen Modal
    this.titleBackdrop = document.createElement('div');
    this.titleBackdrop.className = 'overlay-backdrop visible';
    const titleCard = document.createElement('div');
    titleCard.className = 'modal-card';

    const titleEyebrow = document.createElement('span');
    titleEyebrow.className = 'modal-eyebrow';
    titleEyebrow.textContent = 'A Cozy Kitten Adventure';

    const titleHeading = document.createElement('h1');
    titleHeading.className = 'modal-title';
    titleHeading.textContent = 'Paws Home: Finding Mommy';

    const titleSub = document.createElement('p');
    titleSub.className = 'modal-subtitle';
    titleSub.textContent =
      'Follow Mommy’s golden scent across four sunlit neighborhoods. Watch how strangers act before deciding whom to trust!';

    const titleControls = this.buildControlsGrid();

    const titleActions = document.createElement('div');
    titleActions.className = 'modal-actions';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'primary-btn';
    startBtn.textContent = 'Start Journey';
    startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onStartGame();
    });
    titleActions.appendChild(startBtn);

    titleCard.append(
      titleEyebrow,
      titleHeading,
      titleSub,
      titleControls,
      titleActions
    );
    this.titleBackdrop.appendChild(titleCard);
    this.rootLayer.appendChild(this.titleBackdrop);

    // 5. Pause / Controls / Audio Modal
    this.pauseBackdrop = document.createElement('div');
    this.pauseBackdrop.className = 'overlay-backdrop';
    const pauseCard = document.createElement('div');
    pauseCard.className = 'modal-card';

    const pauseEyebrow = document.createElement('span');
    pauseEyebrow.className = 'modal-eyebrow';
    pauseEyebrow.textContent = 'Paused';

    const pauseHeading = document.createElement('h2');
    pauseHeading.className = 'modal-title';
    pauseHeading.textContent = 'Cozy Catnap & Settings';

    const pauseControls = this.buildControlsGrid();

    const settingsGroup = document.createElement('div');
    settingsGroup.className = 'settings-group';

    const musicRow = this.createToggleRow(
      'Cozy Kalimba Music',
      initialAudio.bgmEnabled,
      (checked) => this.callbacks.onAudioSettingsChange({ bgmEnabled: checked })
    );
    this.musicCheckbox = musicRow.checkbox;
    settingsGroup.appendChild(musicRow.row);

    const sfxRow = this.createToggleRow(
      'Sound Effects & Meows',
      initialAudio.sfxEnabled,
      (checked) => this.callbacks.onAudioSettingsChange({ sfxEnabled: checked })
    );
    this.sfxCheckbox = sfxRow.checkbox;
    settingsGroup.appendChild(sfxRow.row);

    const muteRow = this.createToggleRow(
      'Mute All Audio',
      initialAudio.masterMuted,
      (checked) => this.callbacks.onAudioSettingsChange({ masterMuted: checked })
    );
    this.muteCheckbox = muteRow.checkbox;
    settingsGroup.appendChild(muteRow.row);

    // Volume slider row
    const volRow = document.createElement('label');
    volRow.className = 'toggle-row';
    const volTextWrap = document.createElement('span');
    volTextWrap.textContent = 'Master Volume ';
    this.volumeLabelEl = document.createElement('span');
    this.volumeLabelEl.textContent = `(${Math.round(initialAudio.volume * 100)}%)`;
    volTextWrap.appendChild(this.volumeLabelEl);

    this.volumeSlider = document.createElement('input');
    this.volumeSlider.type = 'range';
    this.volumeSlider.min = '0';
    this.volumeSlider.max = '100';
    this.volumeSlider.value = String(Math.round(initialAudio.volume * 100));
    this.volumeSlider.style.width = '140px';
    this.volumeSlider.style.accentColor = 'var(--terracotta)';
    this.volumeSlider.addEventListener('input', () => {
      const val = Number(this.volumeSlider.value) / 100;
      this.volumeLabelEl.textContent = `(${this.volumeSlider.value}%)`;
      this.callbacks.onAudioSettingsChange({ volume: val });
    });
    volRow.append(volTextWrap, this.volumeSlider);
    settingsGroup.appendChild(volRow);

    const pointerLockRow = this.createToggleRow(
      'Click-to-Lock Mouse Camera',
      initialPointerLock,
      (checked) => this.callbacks.onPointerLockChange(checked)
    );
    this.pointerLockCheckbox = pointerLockRow.checkbox;
    settingsGroup.appendChild(pointerLockRow.row);

    const pauseActions = document.createElement('div');
    pauseActions.className = 'modal-actions';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'primary-btn';
    resumeBtn.textContent = 'Resume';
    resumeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onResumeGame();
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'secondary-btn';
    restartBtn.textContent = 'Restart Journey';
    restartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onRestartGame();
    });

    pauseActions.append(resumeBtn, restartBtn);
    pauseCard.append(
      pauseEyebrow,
      pauseHeading,
      pauseControls,
      settingsGroup,
      pauseActions
    );
    this.pauseBackdrop.appendChild(pauseCard);
    this.rootLayer.appendChild(this.pauseBackdrop);

    // 6. Journey Summary Modal
    this.summaryBackdrop = document.createElement('div');
    this.summaryBackdrop.className = 'overlay-backdrop';
    const summaryCard = document.createElement('div');
    summaryCard.className = 'modal-card';

    const summaryEyebrow = document.createElement('span');
    summaryEyebrow.className = 'modal-eyebrow';
    summaryEyebrow.textContent = 'Safe & Sound';

    const summaryTitle = document.createElement('h2');
    summaryTitle.className = 'modal-title';
    summaryTitle.textContent = 'Home in Mommy’s Paws!';

    const summarySub = document.createElement('p');
    summarySub.className = 'modal-subtitle';
    summarySub.textContent =
      'Mochi followed every clue, trusted wise friends, and found Mommy on the sunny porch.';

    const statsGrid = document.createElement('div');
    statsGrid.className = 'summary-stats-grid';

    const timeCard = this.createStatCard('Time');
    this.summaryTimeEl = timeCard.valueEl;
    const heartsCard = this.createStatCard('Courage Hearts');
    this.summaryHeartsEl = heartsCard.valueEl;
    const kindCard = this.createStatCard('Kind Friends Made');
    this.summaryKindEl = kindCard.valueEl;
    const meaniesCard = this.createStatCard('Meanies Outsmarted');
    this.summaryMeaniesEl = meaniesCard.valueEl;
    const treatsCard = this.createStatCard('Treats Found', true);
    this.summaryTreatsEl = treatsCard.valueEl;

    statsGrid.append(
      timeCard.card,
      heartsCard.card,
      kindCard.card,
      meaniesCard.card,
      treatsCard.card
    );

    const summaryActions = document.createElement('div');
    summaryActions.className = 'modal-actions';
    const playAgainBtn = document.createElement('button');
    playAgainBtn.type = 'button';
    playAgainBtn.className = 'primary-btn';
    playAgainBtn.textContent = 'Play Again';
    playAgainBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onRestartGame();
    });
    summaryActions.appendChild(playAgainBtn);

    summaryCard.append(
      summaryEyebrow,
      summaryTitle,
      summarySub,
      statsGrid,
      summaryActions
    );
    this.summaryBackdrop.appendChild(summaryCard);
    this.rootLayer.appendChild(this.summaryBackdrop);

    this.container.appendChild(this.rootLayer);
  }

  public setPointerLockEnabled(enabled: boolean): void {
    this.pointerLockCheckbox.checked = enabled;
  }

  public update(state: HUDState): void {
    if (this.disposed) return;

    // 1. Phase visibility
    if (state.phase !== this.lastPhase) {
      this.lastPhase = state.phase;
      this.titleBackdrop.classList.toggle('visible', state.phase === 'title');
      this.pauseBackdrop.classList.toggle('visible', state.phase === 'paused');
      this.summaryBackdrop.classList.toggle('visible', state.phase === 'summary');
      this.reunionBanner.classList.toggle('visible', state.phase === 'reunion');
      this.hudRoot.style.opacity =
        state.phase === 'playing' || state.phase === 'paused' ? '1' : '0';

      if (state.phase === 'summary') {
        this.renderSummaryStats(state);
      }
      if (state.phase === 'paused') {
        this.syncAudioControls(state.audio);
      }
    }

    // 2. Sniff golden vignette
    if (state.sniffing !== this.lastSniffing) {
      this.lastSniffing = state.sniffing;
      this.sniffVignette.classList.toggle('active', state.sniffing);
      this.sniffPill.style.display = state.sniffing ? 'inline-flex' : 'none';
    }

    // 3. Hearts
    if (
      state.courageHearts !== this.lastHearts ||
      state.maxHearts !== this.lastMaxHearts
    ) {
      if (this.lastHearts !== -1 && state.courageHearts !== this.lastHearts) {
        const hurt = state.courageHearts < this.lastHearts;
        this.heartsBadge.animate(
          hurt
            ? [
                { transform: 'translateX(0)' },
                { transform: 'translateX(-5px)' },
                { transform: 'translateX(5px)' },
                { transform: 'translateX(0)' },
              ]
            : [
                { transform: 'scale(1)' },
                { transform: 'scale(1.08)' },
                { transform: 'scale(1)' },
              ],
          { duration: 260, easing: 'ease-out' }
        );
      }
      this.lastHearts = state.courageHearts;
      this.lastMaxHearts = state.maxHearts;
      for (let i = 0; i < this.heartEls.length; i++) {
        const full = i < state.courageHearts;
        this.heartEls[i].className = full
          ? 'heart-icon full'
          : 'heart-icon empty';
        this.heartEls[i].textContent = full ? '♥' : '♡';
      }
    }

    // 4. Status pills
    if (state.hidden !== this.lastHidden) {
      this.lastHidden = state.hidden;
      this.hiddenPill.style.display = state.hidden ? 'inline-flex' : 'none';
    }
    if (state.speedBoostActive !== this.lastSpeedBoost) {
      this.lastSpeedBoost = state.speedBoostActive;
      this.speedPill.style.display = state.speedBoostActive
        ? 'inline-flex'
        : 'none';
    }

    // 5. Zone name
    if (state.zoneName !== this.lastZoneName) {
      this.lastZoneName = state.zoneName;
      this.zoneNameEl.textContent = state.zoneName;
    }

    // 6. FPS pill
    const roundedFps = Math.max(0, Math.round(state.fps));
    if (roundedFps !== this.lastFps) {
      this.lastFps = roundedFps;
      this.fpsPill.textContent = `${roundedFps} FPS`;
    }

    // 7. Toast notification
    if (state.toastMessage !== this.lastToast) {
      this.lastToast = state.toastMessage;
      if (state.toastMessage) {
        this.toastBanner.textContent = state.toastMessage;
        this.toastBanner.classList.add('visible');
      } else {
        this.toastBanner.classList.remove('visible');
      }
    }

    // 8. Contextual prompt bar (strictly natural prompts, zero GOOD/BAD labels)
    const promptKey = state.prompt
      ? `${state.prompt.keyBadge ?? ''}|${state.prompt.text}|${state.prompt.subtext ?? ''}`
      : '';
    if (promptKey !== this.lastPromptKey) {
      this.lastPromptKey = promptKey;
      if (state.prompt) {
        this.promptKeyEl.textContent = state.prompt.keyBadge ?? 'E';
        this.promptKeyEl.style.display = state.prompt.keyBadge
          ? 'inline-flex'
          : 'none';
        this.promptTextEl.textContent = state.prompt.text;
        this.promptSubtextEl.textContent = state.prompt.subtext ?? '';
        this.promptSubtextEl.style.display = state.prompt.subtext
          ? 'block'
          : 'none';
        this.promptBar.classList.add('visible');
      } else {
        this.promptBar.classList.remove('visible');
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rootLayer.remove();
  }

  private renderSummaryStats(state: HUDState): void {
    const { stats } = state;
    this.summaryTimeEl.textContent = formatDuration(stats.elapsedSeconds);
    this.summaryHeartsEl.textContent = `${stats.courageHearts} / ${stats.maxHearts}`;
    this.summaryKindEl.textContent = `${stats.kindFriendsMade} / ${stats.totalKindFriends}`;
    this.summaryMeaniesEl.textContent = `${stats.meaniesOutsmarted} / ${stats.totalMeanies}`;
    this.summaryTreatsEl.textContent = `${stats.treatsFound} / ${stats.totalTreats}`;
  }

  private syncAudioControls(audio: AudioSettings): void {
    this.musicCheckbox.checked = audio.bgmEnabled;
    this.sfxCheckbox.checked = audio.sfxEnabled;
    this.muteCheckbox.checked = audio.masterMuted;
    const pct = String(Math.round(audio.volume * 100));
    this.volumeSlider.value = pct;
    this.volumeLabelEl.textContent = `(${pct}%)`;
  }

  private buildControlsGrid(): HTMLDivElement {
    const grid = document.createElement('div');
    grid.className = 'controls-grid';

    const items: [string, string][] = [
      ['WASD / Arrows', 'Move Mochi'],
      ['Drag / Trackpad', 'Orbit Camera'],
      ['Space', 'Jump / Climb'],
      ['C / Ctrl', 'Crouch & Hide'],
      ['E', 'Meow (Echo & Test)'],
      ['F', 'Trust / Nuzzle'],
      ['Hold Shift', 'Sniff Scent & Tells'],
      ['Esc / P', 'Pause & Audio'],
    ];

    for (const [keyText, labelText] of items) {
      const row = document.createElement('div');
      row.className = 'control-item';

      const badge = document.createElement('span');
      badge.className = 'key-badge';
      badge.textContent = keyText;

      const desc = document.createElement('span');
      desc.textContent = labelText;

      row.append(badge, desc);
      grid.appendChild(row);
    }

    return grid;
  }

  private createToggleRow(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void
  ): { row: HTMLLabelElement; checkbox: HTMLInputElement } {
    const row = document.createElement('label');
    row.className = 'toggle-row';
    const text = document.createElement('span');
    text.textContent = label;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checked;
    checkbox.addEventListener('change', () => onChange(checkbox.checked));
    row.append(text, checkbox);
    return { row, checkbox };
  }

  private createStatCard(
    label: string,
    wide = false
  ): { card: HTMLDivElement; valueEl: HTMLSpanElement } {
    const card = document.createElement('div');
    card.className = wide ? 'summary-stat-card wide' : 'summary-stat-card';
    const labelEl = document.createElement('span');
    labelEl.className = 'summary-stat-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'summary-stat-value';
    valueEl.textContent = '0';
    card.append(labelEl, valueEl);
    return { card, valueEl };
  }
}

function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
