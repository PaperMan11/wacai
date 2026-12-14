const LEVELS = [
  require('./level1'),
  require('./level2'),
];
function getLevel(id) { for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return LEVELS[i]; return LEVELS[0]; }
function findIndex(id) { for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return i; return 0; }
function nextLevel(id) { return LEVELS[(findIndex(id)+1) % LEVELS.length]; }
module.exports = { LEVELS, getLevel, findIndex, nextLevel };
