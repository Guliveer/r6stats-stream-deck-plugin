import streamDeck from "@elgato/streamdeck";

import { R6LastMatchAction } from "./actions/r6-last-match";
import { R6ProfileLinkAction } from "./actions/r6-profile-link";
import { R6RankInfobarAction } from "./actions/r6-rank-infobar";
import { R6StatisticAction } from "./actions/r6-statistic";
import type { GlobalSettings } from "./settings/types";

// "info" keeps diagnostics useful without recording every message payload. The
// plugin stores no credentials, but the SDK's "trace" level also logs raw
// payloads and profile data, so it is intentionally not used.
streamDeck.logger.setLevel("info");

const statisticAction = new R6StatisticAction();
const rankInfobarAction = new R6RankInfobarAction();
const profileLinkAction = new R6ProfileLinkAction();
const lastMatchAction = new R6LastMatchAction();
streamDeck.actions.registerAction(statisticAction);
streamDeck.actions.registerAction(rankInfobarAction);
streamDeck.actions.registerAction(profileLinkAction);
streamDeck.actions.registerAction(lastMatchAction);

streamDeck.settings.onDidReceiveGlobalSettings<GlobalSettings>((ev) => {
	void statisticAction.onGlobalSettingsChanged(ev.settings);
	void rankInfobarAction.onGlobalSettingsChanged(ev.settings);
	void profileLinkAction.onGlobalSettingsChanged(ev.settings);
	void lastMatchAction.onGlobalSettingsChanged(ev.settings);
});

void streamDeck.connect();
