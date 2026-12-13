import { saveCharacter, loadCharacter, addItemToInventory, addGold, autoEquip, loadDifficulty, difficultyMultiplier } from '../save.js';
import { playerAttack, monsterAttack } from '../combat.js';
import { castDamage, castHeal, castParalyze, castFrenzy, castDaedricWeapon } from '../spells.js';
import { DAEDRIC_WEAPON_ITEM_INDEX } from '../spellEffects.js';
import { isEquippable, equipSlot, SLOT_NAMES } from '../items.js';
import { sfx } from '../audio.js';
import { loadMonsterSprites, drawLayeredMonster } from '../monsterSprites.js';
import { loadMonsterData, loadItemData, loadSpellData } from '../data.js';
import { render, session } from '../session.js';
import { ensureLivePlayer, enterCamp, persistProgress, mountDungeon } from '../play.js';
import { RETURN_POINT } from '../sim/world.js';

export async function drawCombatMonster(monster) {
  const canvas = document.getElementById('combat-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#151210';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!monster.typeIdx) return;
  const monsterO = await loadMonsterSprites();
  // Canvas matches the dungeon view's native 180x176 proportions so the
  // AD_TABLE anchor coordinates (tuned for that size) render at their
  // real extent with no cropping guesswork.
  drawLayeredMonster(ctx, monsterO, monster.typeIdx);
}

export async function showCombat(monster) {
  await ensureLivePlayer();
  const items = await loadItemData();
  const monsterData = await loadMonsterData();
  const spells = await loadSpellData();
  const character = loadCharacter();
  const equipped = (character && character.equipped) || [null, null, null, null, null, null, null];
  const monsterAttrs = (monsterData[monster.typeIdx - 1] && monsterData[monster.typeIdx - 1].stats) || new Array(17).fill(5);

  const spellButtons = session.livePlayer.knownSpellIds.map((id) => {
    const sp = spells[id - 1];
    const affordable = session.livePlayer.magicka >= sp.e;
    return `<button class="btn secondary" data-spell-id="${id}" ${affordable ? '' : 'disabled'}>${sp.name} (${sp.e} MP)</button>`;
  }).join('');

  render(`
    <h1>${monster.name}</h1>
    <canvas id="combat-canvas" width="180" height="176" style="display:block;margin:0 auto;max-width:280px;width:100%;height:auto;background:#151210;border:1px solid #4a3c28;image-rendering:pixelated;"></canvas>
    <div class="sub">
      <div>${session.livePlayer.name} (Lv.${session.livePlayer.level}): ${session.livePlayer.hp} / ${session.livePlayer.maxHp} HP &nbsp; ${session.livePlayer.maxMagicka ? `${session.livePlayer.magicka} / ${session.livePlayer.maxMagicka} MP` : ''}</div>
      <div>${monster.name}: ${monster.hp} / ${monster.maxHp} HP</div>
    </div>
    <div class="error" id="log"></div>
    <div class="btn-row">
      <button class="btn secondary" id="flee">Flee</button>
      <button class="btn" id="attack">Attack</button>
    </div>
    ${spellButtons ? `<div class="btn-row" id="spell-row" style="flex-wrap:wrap">${spellButtons}</div>` : ''}
  `);
  drawCombatMonster(monster);
  const log = document.getElementById('log');
  const refresh = () => {
    document.querySelector('.sub').innerHTML = `
      <div>${session.livePlayer.name} (Lv.${session.livePlayer.level}): ${session.livePlayer.hp} / ${session.livePlayer.maxHp} HP &nbsp; ${session.livePlayer.maxMagicka ? `${session.livePlayer.magicka} / ${session.livePlayer.maxMagicka} MP` : ''}</div>
      <div>${monster.name}: ${monster.hp} / ${monster.maxHp} HP</div>
    `;
  };

  function afterPlayerAction(msg, progress) {
    if (progress && progress.charLeveledUp) { msg += ` ${session.livePlayer.name} reached Level ${session.livePlayer.level}!`; sfx.levelUp(); }
    else if (progress && progress.skillLeveledUp) msg += ' (Skill improved!)';
    if (monster.hp <= 0) {
      monster.alive = false;
      log.textContent = msg + ` ${monster.name} is defeated!`;
      refresh();
      sfx.victory();
      persistProgress();
      setTimeout(() => mountDungeon(), 900);
      return;
    }
    if (monster.paralyzedTurns > 0) {
      monster.paralyzedTurns--;
      msg += ` ${monster.name} is paralyzed and can't act!`;
    } else {
      const counter = monsterAttack(monster, session.livePlayer, items, equipped, session.livePlayer.skillPairs, monsterAttrs, difficultyMultiplier(loadDifficulty()));
      msg += counter.hit ? ` ${monster.name} hits back for ${counter.damage}.` : ` ${monster.name} missed.`;
      if (counter.hit) sfx.hit();
    }
    log.textContent = msg;
    refresh();
    persistProgress();
    if (session.livePlayer.hp <= 0) { sfx.defeat(); showGameOver(); }
  }

  document.getElementById('flee').addEventListener('click', () => mountDungeon());
  document.getElementById('attack').addEventListener('click', () => {
    const result = playerAttack(session.livePlayer, monster, items, equipped, session.livePlayer.skillPairs, monsterAttrs);
    const msg = result.hit ? `You hit ${monster.name} for ${result.damage}.` : `You missed ${monster.name}.`;
    result.hit ? sfx.hit() : sfx.miss();
    afterPlayerAction(msg, result);
  });
  document.querySelectorAll('[data-spell-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.spellId);
      const sp = spells[id - 1];
      let msg;
      let r;
      if (id === 11) { // Damage
        r = castDamage(session.livePlayer, monster, monsterAttrs, session.livePlayer.skillPairs, sp);
        msg = r.hit ? `${sp.name} strikes ${monster.name} for ${r.damage}.` : `${sp.name} fizzles.`;
        sfx.cast();
      } else if (id === 21) { // Heal Wound
        r = castHeal(session.livePlayer, session.livePlayer.skillPairs, sp);
        msg = r.healed > 0 ? `${sp.name} restores ${r.healed} HP.` : `${sp.name} fizzles.`;
        sfx.heal();
      } else if (id === 16) { // Paralyze
        r = castParalyze(session.livePlayer, monster, monsterAttrs, session.livePlayer.skillPairs, sp);
        msg = r.turns > 0 ? `${monster.name} is paralyzed!` : `${sp.name} fizzles.`;
        if (r.turns > 0) sfx.paralyze(); else sfx.cast();
      } else if (id === 1) { // Frenzy — real duration-ticked buff now
        r = castFrenzy(session.livePlayer, session.livePlayer.skillPairs, sp);
        msg = r.buffed ? `${sp.name} takes hold.` : `${sp.name} fizzles.`;
        sfx.cast();
      } else if (id === 6) { // Daedric Weapon — real conjure + duration
        r = castDaedricWeapon(session.livePlayer, session.livePlayer.skillPairs, sp);
        if (r.grantItem) {
          const c = loadCharacter();
          addItemToInventory(DAEDRIC_WEAPON_ITEM_INDEX, items.names[DAEDRIC_WEAPON_ITEM_INDEX]);
          autoEquip(DAEDRIC_WEAPON_ITEM_INDEX, equipSlot(items, DAEDRIC_WEAPON_ITEM_INDEX));
          msg = `${sp.name} conjures a blade into your hand.`;
        } else {
          msg = `${sp.name} fizzles.`;
        }
        sfx.cast();
      }
      afterPlayerAction(msg, r);
    });
  });
}

export async function showGameOver() {
  // Real mechanic, confirmed on https://en.uesp.net/wiki/Dawnstar:Getting_Started:
  // "monsters and thieves have looted your dead body for every unequipped
  // item in your inventory, Gift Items excluded... unless they were
  // equipped when you died." Equipped gear is untouched (separate array);
  // among carried-but-unequipped items, only Gift Items (typeGroup 11)
  // survive.
  const items = await loadItemData();
  const c = loadCharacter();
  let lostCount = 0;
  if (c) {
    const kept = (c.inventory || []).filter((it) => {
      const isGift = items.typeGroup[it.index] === 11;
      if (!isGift) lostCount++;
      return isGift;
    });
    c.inventory = kept;
    saveCharacter(c);
  }
  // Save the wake-up straight away, so closing the page here changes nothing.
  // Dead monsters, opened chests and the camp mark all survive death.
  session.livePlayer.hp = session.livePlayer.maxHp;
  if (session.livePlayer.maxMagicka) session.livePlayer.magicka = session.livePlayer.maxMagicka;
  if (session.livePlayer.maxFatigue) session.livePlayer.fatigue = session.livePlayer.maxFatigue;
  session.pos = { ...RETURN_POINT };
  persistProgress();
  render(`
    <h1>You have fallen</h1>
    <p class="sub">A scout found you, but not before someone picked over your corpse. At least you are healthy now.</p>
    ${lostCount > 0 ? `<p class="sub" style="opacity:.75">You lost ${lostCount} unequipped item${lostCount === 1 ? '' : 's'} to looters. Equipped gear and Gift Items were safe.</p>` : ''}
    <div class="btn-row"><button class="btn" id="menu">Continue</button></div>
  `);
  // You wake up in front of Eustacia in Dawnstar, not the main menu.
  document.getElementById('menu').addEventListener('click', () => enterCamp());
}

export async function showChest(chest) {
  const items = await loadItemData();
  const idx = chest.itemIndex;
  const name = items.names[idx];
  const value = items.value[idx] || 0;
  chest.opened = true;
  addItemToInventory(idx, name);
  addGold(value);
  sfx.chest();
  if (value) setTimeout(() => sfx.gold(), 120);
  persistProgress();
  let equipMsg = '';
  if (isEquippable(items, idx)) {
    const slot = equipSlot(items, idx);
    autoEquip(idx, slot);
    equipMsg = ` Equipped to ${SLOT_NAMES[slot]}.`;
  }
  render(`
    <h1>Chest</h1>
    <p class="sub">You found <strong>${name}</strong>${value ? ` (worth ${value} gold)` : ''}.${equipMsg}</p>
    <div class="btn-row"><button class="btn" id="continue">Continue</button></div>
  `);
  document.getElementById('continue').addEventListener('click', () => mountDungeon());
}
