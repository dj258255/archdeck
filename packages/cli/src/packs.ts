// Icon packs the command line knows (icon=lucide:name). Size does not matter here, so every vendored pack is on.
import { registerIconPack } from 'archdeck-core';
import { lucide } from 'archdeck-core/packs/lucide';
import { logo } from 'archdeck-core/packs/logo';
import { tabler } from 'archdeck-core/packs/tabler';

registerIconPack(lucide);
registerIconPack(tabler);
// technology logos (Simple Icons): only drawn where a .dg names icon=logo:<name>; they are trademarks of their owners
registerIconPack(logo);
