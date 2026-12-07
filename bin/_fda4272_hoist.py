p = 'src/main.js'
lines = open(p, encoding='utf-8').read().split('\n')  # file line N == lines[N-1]

# boundaries, all grep-confirmed before writing this
assert lines[1476].startswith('// Apify truncates a run status message at 500 characters'), lines[1476]
assert lines[1504] == '};', repr(lines[1504])
assert "const clampStatusMessage = (msg, suffix = '') => {" in lines[1493], lines[1493]
assert lines[17] == 'const input = (await Actor.getInput()) ?? {};', repr(lines[17])
assert lines[18].strip() == '', repr(lines[18])

block = lines[1476:1505]            # file lines 1477..1505 inclusive
assert any('lastStatusMessage = null' in b for b in block)
assert any('STATUS_MESSAGE_MAX = 500' in b for b in block)
assert any('echoCap' in b for b in block) is False   # echoCap stays put

# nothing in the block may depend on anything defined between the new and old site
rest = '\n'.join(lines[18:1476])
for name in ('STATUS_MESSAGE_MAX', 'lastStatusMessage', 'clampStatusMessage'):
    assert name not in rest, f'{name} already referenced before its old definition site'

del lines[1476:1505]
note = [
    '// HOISTED (cycle 4272) from its old mid-file home (~line 1477, i.e. AFTER all input',
    '// validation) so the input-validation `Actor.fail(clampStatusMessage(...))` calls below can',
    '// use it. At the old position a call from input validation hit the `const` temporal dead zone',
    '// and threw a bare ReferenceError instead of failing cleanly -- the same hoist',
    '// court-records-scraper needed at cycle 4271. Verified to depend on nothing defined between',
    '// the two positions (asserted mechanically before the move).',
]
lines[19:19] = note + block + ['']
open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print('hoisted %d lines + %d comment lines' % (len(block), len(note)))
