import type { AnswerId, Npc, PlanetContentFile, PlanetId, Question } from '../contracts/content.ts';
import { PLANET_IDS } from '../contracts/content.ts';
import type { MountUi, UiContext } from '../contracts/ui-bridge.ts';
import type { GameSessionSnapshot } from '../contracts/session.ts';
import { createSolarMapScene, type SolarMapMode, type SolarMapSceneHandle } from '../scenes/map/solarMapScene.ts';
import '../styles/ui.css';

const LOCALE = 'es';

type ConversationState = {
  npcId: string;
  alreadySolved: boolean;
  answerOrder: [AnswerId, AnswerId, AnswerId];
  selectedAnswerId: AnswerId | null;
  answered: { correct: boolean; answerId: AnswerId } | null;
  bubbleText: string;
};

type PlanetLookups = {
  planet: PlanetContentFile;
  npcsById: Map<string, Npc>;
  questionsByNpcId: Map<string, Question>;
};

class UiRuntime {
  private readonly root: HTMLElement;
  private readonly layer: HTMLDivElement;
  private readonly bubble: HTMLDivElement;
  private readonly ctx: UiContext;
  private readonly planetsById = new Map<string, PlanetLookups>();
  private readonly avatarNames = new Map<string, string>();
  private readonly unsubscribers: Array<() => void> = [];

  private snapshot: GameSessionSnapshot;
  private conversation: ConversationState | null = null;
  private planetPreviewId: PlanetId | null = null;
  private restoreFocusTarget: HTMLElement | null = null;
  private focusTrapDisposer: (() => void) | null = null;
  private bubbleRafId: number | null = null;
  private audioPanelOpen = false;
  private focusAudioToggleOnRender = false;
  private solarMap: SolarMapSceneHandle | null = null;

  constructor(ctx: UiContext) {
    this.ctx = ctx;
    this.snapshot = ctx.getSnapshot();
    this.root = ctx.root;
    this.root.replaceChildren();
    this.root.classList.add('ui-shell');

    this.layer = document.createElement('div');
    this.layer.className = 'ui-layer';
    this.bubble = document.createElement('div');
    this.bubble.className = 'ui-npc-bubble';
    this.bubble.hidden = true;
    this.root.append(this.layer, this.bubble);

    for (const planetFile of ctx.planets) {
      const npcsById = new Map<string, Npc>();
      const questionsByNpcId = new Map<string, Question>();
      for (const npc of planetFile.npcs) npcsById.set(npc.id, npc);
      for (const question of planetFile.questions) questionsByNpcId.set(question.npcId, question);
      this.planetsById.set(planetFile.planet.id, { planet: planetFile, npcsById, questionsByNpcId });
    }

    for (const avatar of this.ctx.manifest.avatars) {
      this.avatarNames.set(avatar.id, this.localized(avatar.name));
    }

    this.unsubscribers.push(
      this.ctx.bus.on('session/changed', ({ snapshot }) => {
        this.snapshot = snapshot;
        if (snapshot.screen !== 'planet-select') this.planetPreviewId = null;
        if (!snapshot.activeNpcId && this.conversation) this.clearConversation();
        this.render();
      }),
      this.ctx.bus.on('conversation/opened', ({ npcId, alreadySolved, answerOrder }) => {
        this.restoreFocusTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.audioPanelOpen = false;
        this.conversation = {
          npcId,
          alreadySolved,
          answerOrder,
          selectedAnswerId: null,
          answered: null,
          bubbleText: alreadySolved ? this.localized(this.ctx.dialogue.alreadySolved) : this.npcGreeting(npcId),
        };
        this.render();
      }),
      this.ctx.bus.on('conversation/answered', ({ npcId, correct, answerId, feedback }) => {
        if (!this.conversation || this.conversation.npcId !== npcId) return;
        this.conversation.selectedAnswerId = answerId;
        this.conversation.answered = { correct, answerId };
        this.conversation.bubbleText = this.localized(feedback);
        this.render();
      }),
      this.ctx.bus.on('conversation/closed', () => {
        this.clearConversation();
        this.render();
      }),
      this.createGlobalKeyHandlers(),
    );

    this.render();
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
    this.clearConversation();
    this.disposeSolarMap();
    this.layer.replaceChildren();
    this.bubble.remove();
  }

  private clearConversation(): void {
    this.conversation = null;
    this.stopBubbleLoop();
    if (this.focusTrapDisposer) {
      this.focusTrapDisposer();
      this.focusTrapDisposer = null;
    }
    this.bubble.hidden = true;
    if (this.restoreFocusTarget) this.restoreFocusTarget.focus();
    this.restoreFocusTarget = null;
  }

  private localized(text: { es: string }): string {
    return text[LOCALE] ?? text.es;
  }

  private uiText(key: string): string {
    return this.localized(this.ctx.strings[key] ?? { es: '' });
  }

  private activePlanetData(): PlanetLookups | null {
    return this.snapshot.planetId ? (this.planetsById.get(this.snapshot.planetId) ?? null) : null;
  }

  private activeQuestion(): Question | null {
    if (!this.conversation) return null;
    const planetData = this.activePlanetData();
    return planetData ? (planetData.questionsByNpcId.get(this.conversation.npcId) ?? null) : null;
  }

  private npcGreeting(npcId: string): string {
    const planetData = this.activePlanetData();
    const npc = planetData ? planetData.npcsById.get(npcId) : undefined;
    return npc ? this.localized(npc.greeting) : '';
  }

  private render(): void {
    if (this.snapshot.screen !== 'landing' && this.snapshot.screen !== 'planet-select') this.disposeSolarMap();
    this.layer.replaceChildren();
    if (this.snapshot.screen === 'landing') this.renderLanding();
    if (this.snapshot.screen === 'avatar-select') this.renderAvatarSelection();
    if (this.snapshot.screen === 'planet-select') this.renderPlanetSelection();
    if (this.snapshot.screen === 'exploring') this.renderExploring();
    if (this.snapshot.screen === 'results') this.renderResults();
    this.renderConversation();
    this.renderBubble();
    if (this.focusAudioToggleOnRender) {
      const toggle = this.layer.querySelector<HTMLElement>('[data-testid="ui-audio-toggle"]');
      if (toggle) toggle.focus();
      this.focusAudioToggleOnRender = false;
    }
  }

  private createPanel(title: string): HTMLElement {
    const panel = document.createElement('section');
    panel.className = 'ui-panel interactive';
    const heading = document.createElement('h1');
    heading.className = 'ui-title';
    heading.textContent = title;
    panel.append(heading);
    return panel;
  }

  private renderLanding(): void {
    const panel = this.createPanel(this.uiText('title'));
    panel.classList.add('ui-panel-landing');

    const subtitle = document.createElement('p');
    subtitle.className = 'ui-subtitle';
    subtitle.textContent = this.uiText('landing.subtitle');

    const artwork = document.createElement('div');
    artwork.className = 'ui-cover-art';
    artwork.setAttribute('aria-hidden', 'true');
    this.ensureSolarMap('landing', artwork);

    const startButton = document.createElement('button');
    startButton.type = 'button';
    startButton.className = 'ui-btn ui-btn-primary interactive';
    startButton.dataset.testid = 'ui-start';
    startButton.autofocus = true;
    startButton.textContent = this.uiText('landing.start');
    startButton.addEventListener('click', () => {
      void this.ctx.audio?.unlock();
      this.ctx.bus.emit('cmd/start', {});
    });

    panel.append(artwork, subtitle, startButton);
    this.layer.append(panel);
  }

  private renderAvatarSelection(): void {
    const panel = this.createPanel(this.uiText('avatar.title'));
    panel.classList.add('ui-panel-wide');

    const hint = document.createElement('p');
    hint.className = 'ui-subtitle';
    hint.textContent = this.uiText('avatar.hint');

    const list = document.createElement('div');
    list.className = 'ui-avatar-grid';

    for (const avatar of this.ctx.manifest.avatars) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ui-card ui-avatar-card interactive';
      button.dataset.avatarId = avatar.id;

      const media = document.createElement('div');
      media.className = 'ui-avatar-media';
      if (avatar.thumbnail) {
        const image = document.createElement('img');
        image.className = 'ui-avatar-thumb';
        image.src = avatar.thumbnail;
        image.alt = '';
        media.append(image);
      } else {
        media.classList.add('ui-avatar-placeholder');
        media.style.setProperty('--avatar-hue', String(this.colorSeed(avatar.id)));
        const mark = document.createElement('span');
        mark.className = 'ui-avatar-placeholder-mark';
        mark.textContent = this.localized(avatar.name).slice(0, 1);
        media.append(mark);
      }

      const label = document.createElement('span');
      label.className = 'ui-card-title';
      label.textContent = this.localized(avatar.name);
      button.append(media, label);
      button.addEventListener('click', () => this.ctx.bus.emit('cmd/select-avatar', { avatarId: avatar.id }));
      list.append(button);
    }

    panel.append(hint, list);
    this.layer.append(panel);
  }

  private renderPlanetSelection(): void {
    const panel = this.createPanel(this.uiText('planet.title'));
    panel.classList.add('ui-panel-wide');

    const hint = document.createElement('p');
    hint.className = 'ui-subtitle';
    hint.textContent = this.uiText('planet.hint');

    const content = document.createElement('div');
    content.className = 'ui-planet-layout';
    const mapShell = document.createElement('section');
    mapShell.className = 'ui-map-shell interactive';
    mapShell.setAttribute('aria-label', this.uiText('planet.mapAriaLabel'));
    const mapHost = document.createElement('div');
    mapHost.className = 'ui-map-host';
    mapShell.append(mapHost);
    this.ensureSolarMap('planet-select', mapHost);

    const mapHint = document.createElement('p');
    mapHint.className = 'ui-map-hint';
    mapHint.textContent = this.uiText('planet.previewHint');
    const scaleDisclaimer = document.createElement('p');
    scaleDisclaimer.className = 'ui-scale-note';
    scaleDisclaimer.textContent = this.uiText('planet.scaleDisclaimer');
    mapShell.append(mapHint, scaleDisclaimer);

    const controls = document.createElement('div');
    controls.className = 'ui-planet-controls';
    const controlsTitle = document.createElement('h2');
    controlsTitle.className = 'ui-preview-title';
    controlsTitle.textContent = this.uiText('planet.accessibleListTitle');
    const list = document.createElement('div');
    list.className = 'ui-planet-list';

    for (const planetId of PLANET_IDS) {
      const available = this.planetsById.get(planetId) ?? null;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ui-card ui-planet-item interactive';
      button.dataset.planetId = planetId;
      button.disabled = !available;

      const name = document.createElement('span');
      name.className = 'ui-card-title';
      name.textContent = available ? this.localized(available.planet.planet.name) : this.uiText('planet.' + planetId + '.name');

      const status = document.createElement('span');
      status.className = 'ui-card-meta';
      status.textContent = available ? '' : this.uiText('planet.soon');
      if (!available) button.classList.add('is-disabled');

      const setPreview = () => {
        this.setPlanetPreviewId(planetId);
      };
      button.addEventListener('focus', setPreview);
      button.addEventListener('mouseenter', setPreview);
      button.addEventListener('click', () => this.selectPlanet(planetId));

      button.append(name, status);
      list.append(button);
    }

    list.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const direct = target?.closest<HTMLButtonElement>('button[data-planet-id]');
      const atPoint =
        event instanceof MouseEvent
          ? (document.elementFromPoint(event.clientX, event.clientY)?.closest('button[data-planet-id]') as HTMLButtonElement | null)
          : null;
      const button = direct ?? atPoint;
      const planetId = button?.dataset.planetId;
      if (!planetId || !PLANET_IDS.includes(planetId as PlanetId)) return;
      this.selectPlanet(planetId as PlanetId);
    });
    list.addEventListener('pointerup', (event) => {
      if (!(event instanceof PointerEvent) || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('button[data-planet-id]');
      const planetId = button?.dataset.planetId;
      if (!planetId || !PLANET_IDS.includes(planetId as PlanetId)) return;
      this.selectPlanet(planetId as PlanetId);
    });

    this.installPlanetListArrowNavigation(list);

    const preview = document.createElement('aside');
    preview.className = 'ui-preview';
    preview.dataset.testid = 'ui-planet-preview';
    controls.append(controlsTitle, list, preview);
    content.append(mapShell, controls);

    panel.append(hint, content);
    this.layer.append(panel);
    this.updatePlanetPreview();
  }

  private setPlanetPreviewId(planetId: PlanetId | null): void {
    this.planetPreviewId = planetId;
    this.updatePlanetPreview();
    this.solarMap?.setFocusedPlanet(planetId);
  }

  private updatePlanetPreview(): void {
    const preview = this.layer.querySelector<HTMLElement>('[data-testid="ui-planet-preview"]');
    if (!preview) return;

    if (!this.planetPreviewId) {
      preview.innerHTML = '<p>' + this.uiText('planet.previewHint') + '</p>';
      return;
    }

    const available = this.planetsById.get(this.planetPreviewId) ?? null;
    if (!available) {
      preview.innerHTML =
        '<h2 class="ui-preview-title">' +
        this.uiText('planet.' + this.planetPreviewId + '.name') +
        '</h2><p>' +
        this.uiText('planet.unavailableSummary') +
        '</p>';
      return;
    }

    preview.innerHTML =
      '<h2 class="ui-preview-title">' +
      this.localized(available.planet.planet.name) +
      '</h2><p>' +
      this.briefPlanetDescription(this.localized(available.planet.planet.description)) +
      '</p>';
  }

  private briefPlanetDescription(description: string): string {
    const firstSentence = description.split('. ')[0] ?? description;
    const normalized = firstSentence.trim();
    return normalized.length > 200 ? normalized.slice(0, 197).trimEnd() + '…' : normalized;
  }

  private installPlanetListArrowNavigation(list: HTMLElement): void {
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button')];
    buttons.forEach((button, index) => {
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowDown' && event.key !== 'ArrowLeft' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        const next = buttons[(index + step + buttons.length) % buttons.length];
        next?.focus();
      });
    });
  }

  private selectPlanet(planetId: PlanetId): void {
    if (!this.planetsById.has(planetId)) return;
    this.ctx.bus.emit('cmd/select-planet', { planetId });
  }

  private ensureSolarMap(mode: SolarMapMode, host: HTMLElement): void {
    if (!this.solarMap) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.solarMap = createSolarMapScene({
        root: host,
        mode,
        planets: PLANET_IDS.map((id) => ({ id, available: this.planetsById.has(id) })),
        reducedMotion,
        onHoverChange: (planetId) => {
          if (this.snapshot.screen !== 'planet-select') return;
          if (!planetId) return;
          this.setPlanetPreviewId(planetId);
        },
        onFocusChange: (planetId) => {
          if (this.snapshot.screen !== 'planet-select') return;
          this.setPlanetPreviewId(planetId);
        },
        onActivate: (planetId) => {
          this.selectPlanet(planetId);
        },
      });
    } else {
      this.solarMap.setMode(mode);
      host.append(this.solarMap.root);
    }

    if ((import.meta.env.DEV || import.meta.env.VITE_E2E === '1') && this.solarMap) {
      const uiWindow = window as Window & { __uiMapStats?: () => unknown };
      uiWindow.__uiMapStats = () => this.solarMap?.getMetrics();
    }
  }

  private disposeSolarMap(): void {
    this.solarMap?.dispose();
    this.solarMap = null;
  }

  private renderExploring(): void {
    const hud = document.createElement('section');
    hud.className = 'ui-hud interactive';
    const planetData = this.activePlanetData();

    const details = document.createElement('div');
    details.className = 'ui-hud-details';

    const title = document.createElement('h2');
    title.className = 'ui-hud-planet';
    title.textContent = planetData ? this.localized(planetData.planet.planet.name) : '';

    const score = document.createElement('p');
    score.className = 'ui-hud-score';
    score.textContent = this.uiText('hud.score') + ': ' + String(this.snapshot.stats.score);
    details.append(title, score);

    const endButton = document.createElement('button');
    endButton.type = 'button';
    endButton.className = 'ui-btn ui-btn-danger interactive ui-hud-end';
    endButton.dataset.testid = 'ui-end-game';
    endButton.textContent = this.uiText('hud.endGame');
    endButton.addEventListener('click', () => this.ctx.bus.emit('cmd/end-game', {}));

    hud.append(details, this.renderAudioControls(), endButton);
    this.layer.append(hud);
  }

  private renderAudioControls(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'ui-audio-wrap';

    const toggleButton = document.createElement('button');
    toggleButton.type = 'button';
    toggleButton.className = 'ui-btn interactive ui-audio-trigger';
    toggleButton.dataset.testid = 'ui-audio-toggle';
    toggleButton.setAttribute('aria-expanded', this.audioPanelOpen ? 'true' : 'false');
    const panelId = 'ui-audio-panel';
    toggleButton.setAttribute('aria-controls', panelId);
    toggleButton.textContent = '🔊 ' + this.uiText('audio.toggle');
    toggleButton.addEventListener('click', () => this.setAudioPanelOpen(!this.audioPanelOpen));

    const panel = document.createElement('fieldset');
    panel.className = 'ui-audio';
    panel.id = panelId;
    panel.hidden = !this.audioPanelOpen;

    const legend = document.createElement('legend');
    legend.textContent = this.uiText('audio.title');
    panel.append(legend);

    if (!this.ctx.audio) {
      const text = document.createElement('p');
      text.className = 'ui-audio-unavailable';
      text.textContent = this.uiText('audio.unavailable');
      panel.append(text);
      wrap.append(toggleButton, panel);
      return wrap;
    }

    const settings = this.ctx.audio.getSettings();
    const channels: Array<{ key: 'music' | 'sfx'; enabled: boolean; volume: number; label: string }> = [
      { key: 'music', enabled: settings.musicEnabled, volume: settings.musicVolume, label: this.uiText('audio.music') },
      { key: 'sfx', enabled: settings.sfxEnabled, volume: settings.sfxVolume, label: this.uiText('audio.sfx') },
    ];

    for (const channel of channels) {
      const row = document.createElement('div');
      row.className = 'ui-audio-row';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'ui-audio-toggle';
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = channel.enabled;
      toggle.addEventListener('change', () => {
        if (!this.ctx.audio) return;
        if (channel.key === 'music') this.ctx.audio.updateSettings({ musicEnabled: toggle.checked });
        if (channel.key === 'sfx') this.ctx.audio.updateSettings({ sfxEnabled: toggle.checked });
        slider.disabled = !toggle.checked;
      });
      const toggleText = document.createElement('span');
      toggleText.textContent = channel.label;
      toggleLabel.append(toggle, toggleText);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1';
      slider.step = '0.01';
      slider.value = String(channel.volume);
      slider.disabled = !channel.enabled;
      slider.setAttribute('aria-label', this.uiText('audio.volume') + ' ' + channel.label);
      slider.addEventListener('input', () => {
        const value = Number(slider.value);
        if (!this.ctx.audio) return;
        if (channel.key === 'music') this.ctx.audio.updateSettings({ musicVolume: value });
        if (channel.key === 'sfx') this.ctx.audio.updateSettings({ sfxVolume: value });
      });

      row.append(toggleLabel, slider);
      panel.append(row);
    }

    wrap.append(toggleButton, panel);
    return wrap;
  }

  private renderConversation(): void {
    if (this.snapshot.screen !== 'exploring' || !this.conversation || !this.snapshot.activeNpcId) return;

    const planetData = this.activePlanetData();
    const npc = planetData ? planetData.npcsById.get(this.conversation.npcId) : undefined;
    const question = this.conversation.alreadySolved ? null : this.activeQuestion();
    if (!npc || (!this.conversation.alreadySolved && !question)) return;

    const container = document.createElement('section');
    container.className = 'ui-conversation interactive';
    container.dataset.testid = 'ui-conversation';

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'ui-conversation-close interactive';
    closeButton.textContent = this.uiText('conversation.close');
    closeButton.addEventListener('click', () => this.closeConversation());

    const npcName = document.createElement('p');
    npcName.className = 'ui-conversation-name';
    npcName.textContent = this.localized(npc.name);

    const footer = document.createElement('div');
    footer.className = 'ui-conversation-footer';

    const showContinue = this.conversation.alreadySolved || this.conversation.answered?.correct === true;

    if (this.conversation.alreadySolved) {
      const solvedMessage = document.createElement('p');
      solvedMessage.className = 'ui-conversation-message';
      solvedMessage.textContent = this.localized(this.ctx.dialogue.alreadySolved);
      container.append(closeButton, npcName, solvedMessage);
    } else if (question) {
      const questionText = document.createElement('p');
      questionText.className = 'ui-conversation-question';
      questionText.textContent = this.localized(question.text);

      const answers = document.createElement('div');
      answers.className = 'ui-answer-list';

      this.conversation.answerOrder.forEach((answerId, index) => {
        const answer = question.answers.find((item) => item.id === answerId);
        if (!answer) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ui-answer interactive';
        button.dataset.answerId = answer.id;
        button.disabled = showContinue;
        if (this.conversation?.selectedAnswerId === answer.id) button.classList.add('is-selected');

        const number = document.createElement('span');
        number.className = 'ui-answer-number';
        number.textContent = String(index + 1);

        const text = document.createElement('span');
        text.className = 'ui-answer-text';
        text.textContent = this.localized(answer.text);

        button.append(number, text);
        button.addEventListener('click', () => this.answer(this.conversation!.npcId, answer.id));
        answers.append(button);
      });

      const explanation = document.createElement('p');
      explanation.className = 'ui-conversation-explanation';
      explanation.textContent = this.conversation.answered?.correct ? this.localized(question.explanation) : '';
      container.append(closeButton, npcName, questionText, answers, explanation);
    }

    if (showContinue) {
      const continueButton = document.createElement('button');
      continueButton.type = 'button';
      continueButton.className = 'ui-btn ui-btn-primary interactive';
      continueButton.dataset.testid = 'ui-conversation-continue';
      continueButton.textContent = this.uiText('conversation.continue');
      continueButton.addEventListener('click', () => this.closeConversation());
      footer.append(continueButton);
    }

    container.append(footer);
    this.layer.append(container);

    if (this.focusTrapDisposer) this.focusTrapDisposer();
    this.focusTrapDisposer = this.createConversationKeyHandlers(container);

    if (!container.contains(document.activeElement)) {
      const firstFocusable = container.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled])');
      if (firstFocusable) firstFocusable.focus();
    }
  }

  private answer(npcId: string, answerId: AnswerId): void {
    if (!this.conversation || this.conversation.npcId !== npcId) return;
    this.conversation.selectedAnswerId = answerId;
    this.ctx.bus.emit('cmd/answer', { npcId, answerId });
    this.render();
  }

  private closeConversation(): void {
    if (!this.conversation) return;
    this.ctx.bus.emit('cmd/close-conversation', { npcId: this.conversation.npcId });
  }

  private createGlobalKeyHandlers(): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (this.conversation || !this.audioPanelOpen) return;
      event.preventDefault();
      event.stopPropagation();
      this.setAudioPanelOpen(false, true);
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }

  private setAudioPanelOpen(open: boolean, focusToggleAfterClose = false): void {
    if (this.audioPanelOpen === open) return;
    this.audioPanelOpen = open;
    if (!open && focusToggleAfterClose) this.focusAudioToggleOnRender = true;
    this.render();
  }

  private createConversationKeyHandlers(container: HTMLElement): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!this.conversation || this.snapshot.screen !== 'exploring') return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeConversation();
        return;
      }

      if (event.key === 'Tab') {
        const focusable = [...container.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')];
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (first && last && event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (first && last && !event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }

      if (this.conversation.alreadySolved || this.conversation.answered?.correct) return;
      const answerIndex = this.keyToAnswerIndex(event.key);
      if (answerIndex === null) return;

      event.preventDefault();
      event.stopPropagation();
      const answerId = this.conversation.answerOrder[answerIndex];
      if (answerId) this.answer(this.conversation.npcId, answerId);
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }

  private keyToAnswerIndex(key: string): 0 | 1 | 2 | null {
    if (key === '1' || key === 'Numpad1') return 0;
    if (key === '2' || key === 'Numpad2') return 1;
    if (key === '3' || key === 'Numpad3') return 2;
    return null;
  }

  private renderBubble(): void {
    if (this.snapshot.screen !== 'exploring' || !this.conversation) {
      this.bubble.hidden = true;
      this.stopBubbleLoop();
      return;
    }

    this.bubble.textContent = this.conversation.bubbleText;
    this.bubble.hidden = false;
    this.startBubbleLoop();
  }

  private startBubbleLoop(): void {
    if (this.bubbleRafId !== null || !this.conversation) return;

    const step = () => {
      if (!this.conversation) {
        this.bubbleRafId = null;
        return;
      }

      const anchor = this.ctx.bridge.npcBubbleAnchor(this.conversation.npcId);
      if (!anchor || !anchor.visible) {
        this.bubble.style.opacity = '0';
      } else {
        this.bubble.style.opacity = '1';
        this.bubble.style.left = String(anchor.x) + 'px';
        this.bubble.style.top = String(anchor.y) + 'px';
      }
      this.bubbleRafId = window.requestAnimationFrame(step);
    };

    this.bubbleRafId = window.requestAnimationFrame(step);
  }

  private stopBubbleLoop(): void {
    if (this.bubbleRafId === null) return;
    window.cancelAnimationFrame(this.bubbleRafId);
    this.bubbleRafId = null;
  }

  private renderResults(): void {
    const panel = this.createPanel(this.uiText('results.title'));
    panel.classList.add('ui-panel-wide');

    const planetData = this.activePlanetData();
    const avatarName = this.snapshot.avatarId ? (this.avatarNames.get(this.snapshot.avatarId) ?? '') : '';
    const planetName = planetData ? this.localized(planetData.planet.planet.name) : '';

    const summary = document.createElement('div');
    summary.className = 'ui-results-summary';
    summary.innerHTML =
      '<p><strong>' + this.uiText('results.avatar') + ':</strong> ' + avatarName + '</p>' +
      '<p><strong>' + this.uiText('results.planet') + ':</strong> ' + planetName + '</p>';

    const stats = document.createElement('dl');
    stats.className = 'ui-stats';
    const entries: Array<{ label: string; value: string }> = [
      { label: this.uiText('stats.playTime'), value: this.formatDuration(this.snapshot.stats.playTimeMs) },
      { label: this.uiText('stats.score'), value: String(this.snapshot.stats.score) },
      { label: this.uiText('stats.npcsEncountered'), value: String(this.snapshot.stats.npcsEncountered) },
      { label: this.uiText('stats.npcsDiscovered'), value: String(this.snapshot.stats.npcsDiscovered) },
      { label: this.uiText('stats.questionsPassed'), value: String(this.snapshot.stats.questionsPassed) },
      { label: this.uiText('stats.firstTryCorrect'), value: String(this.snapshot.stats.firstTryCorrect) },
      { label: this.uiText('stats.wrongAnswers'), value: String(this.snapshot.stats.wrongAnswers) },
      {
        label: this.uiText('stats.accuracy'),
        value: this.snapshot.stats.accuracyPercent === null ? this.uiText('stats.noAnswers') : String(Math.round(this.snapshot.stats.accuracyPercent)) + '%',
      },
    ];

    for (const entry of entries) {
      const dt = document.createElement('dt');
      dt.textContent = entry.label;
      const dd = document.createElement('dd');
      dd.textContent = entry.value;
      stats.append(dt, dd);
    }

    const education = document.createElement('section');
    education.className = 'ui-education';
    const educationTitle = document.createElement('h2');
    educationTitle.className = 'ui-section-title';
    educationTitle.textContent = this.uiText('results.educationalTitle');

    const topics = document.createElement('ul');
    topics.className = 'ui-bullets';
    for (const topic of planetData?.planet.planet.topics ?? []) {
      const item = document.createElement('li');
      item.textContent = this.localized(topic);
      topics.append(item);
    }

    const solvedNpcIds = Object.values(this.snapshot.npcs)
      .filter((entry) => entry.solved)
      .map((entry) => entry.npcId);

    const discoveredNpcs = document.createElement('ul');
    discoveredNpcs.className = 'ui-bullets';
    const passedQuestions = document.createElement('ul');
    passedQuestions.className = 'ui-bullets';

    for (const npcId of solvedNpcIds) {
      const npc = planetData?.npcsById.get(npcId);
      const question = planetData?.questionsByNpcId.get(npcId);
      if (npc) {
        const npcItem = document.createElement('li');
        npcItem.textContent = this.localized(npc.name);
        discoveredNpcs.append(npcItem);
      }
      if (question) {
        const questionItem = document.createElement('li');
        questionItem.textContent = this.localized(question.text);
        passedQuestions.append(questionItem);
      }
    }

    education.append(
      educationTitle,
      this.titledList(this.uiText('results.topics'), topics),
      this.titledList(this.uiText('results.discoveredNpcs'), discoveredNpcs),
      this.titledList(this.uiText('results.passedQuestions'), passedQuestions),
    );

    const actions = document.createElement('div');
    actions.className = 'ui-results-actions';

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'ui-btn interactive';
    back.textContent = this.uiText('results.backToLanding');
    back.addEventListener('click', () => this.ctx.bus.emit('cmd/back-to-landing', {}));

    const newGame = document.createElement('button');
    newGame.type = 'button';
    newGame.className = 'ui-btn ui-btn-primary interactive';
    newGame.dataset.testid = 'ui-new-game';
    newGame.textContent = this.uiText('results.newGame');
    newGame.addEventListener('click', () => this.ctx.bus.emit('cmd/new-game', {}));

    actions.append(back, newGame);
    panel.append(summary, stats, education, actions);
    this.layer.append(panel);
  }

  private titledList(title: string, list: HTMLElement): HTMLElement {
    const wrapper = document.createElement('section');
    const heading = document.createElement('h3');
    heading.className = 'ui-subsection-title';
    heading.textContent = title;
    wrapper.append(heading, list);
    return wrapper;
  }

  private formatDuration(milliseconds: number): string {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    const minutes = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return minutes + ':' + seconds;
  }

  private colorSeed(value: string): number {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return Math.abs(hash % 360);
  }
}

export const mountUi: MountUi = (ctx) => {
  const runtime = new UiRuntime(ctx);
  return {
    dispose(): void {
      runtime.dispose();
    },
  };
};
