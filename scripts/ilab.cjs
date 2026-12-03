'use strict';
for (const name of require('./course-files.json')) require('../' + name);
module.exports = require('./ilab-core.js')(require('node:crypto'));
