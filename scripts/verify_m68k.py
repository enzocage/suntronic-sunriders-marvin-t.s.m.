import json
import os
import struct
from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_MEM_WRITE, UC_HOOK_CODE
from unicorn.m68k_const import *

BASE = r'C:\Users\enzoc\Desktop\AI Code\Suntronic\SUNTronicTunes-20261127T164806Z-1-001\SUNTronicTunes'
INSTR_DIR = os.path.join(BASE, 'instr')
instr_lower = {f.lower(): f for f in os.listdir(INSTR_DIR) if not f.endswith('.sfk') and f != 'Logfile'}

TEST_CASES = [
    ('Bamiga-obarski.src', 0),
    ('Bio-1.src', 0),
    ('zoids.src', 0),
    ('shades.src', 0),
    ('amanzing.src', 0),
    ('nebulus-two.src', 0),
    ('nebulus-two.src', 5),
    ('paradroid.final', 0),
    ('paradroid.final', 3),
    ('Lightforce', 0),
    ('aliens', 0),
    ('winter_games.src', 0),
    ('MIC-sound-1.src', 0),
    ('ballblaser.src', 0),
    ('mule.src', 0),
    ('shadowfire.src', 0),
    ('The_Eidolon.src', 0),
    ('magnum.src', 0),
    ('kompo04-mix.src', 0),
    ('tank10', 0),
]

H0_BASE = 0x10000
H1_BASE = 0x20000
SAMPLE_BASE = 0x60000
DTG_BASE = 0x08000
RET_ADDR = 0x0F000
STUB_SONGEND = 0x0F010
STUB_SETTIMER = 0x0F014
STUB_WAITDMA = 0x0F018
SP = 0x1F0000


def parse_hunks(data):
    pos = 4
    while struct.unpack('>I', data[pos:pos+4])[0] != 0:
        pos += 4 + struct.unpack('>I', data[pos:pos+4])[0] * 4
    pos += 4
    _, first_h, last_h = struct.unpack('>III', data[pos:pos+12])
    pos += 12
    sizes = [struct.unpack('>I', data[pos+i*4:pos+(i+1)*4])[0] & 0x3fffffff for i in range(last_h - first_h + 1)]
    pos += len(sizes) * 4
    hunks = []
    cur = None
    while pos < len(data):
        htype = struct.unpack('>I', data[pos:pos+4])[0] & 0x3fffffff
        pos += 4
        if htype in (0x3e9, 0x3ea):
            sz = struct.unpack('>I', data[pos:pos+4])[0]
            pos += 4
            cur = {'type': htype, 'data': bytearray(data[pos:pos+sz*4]), 'relocs': []}
            pos += sz * 4
            hunks.append(cur)
        elif htype == 0x3eb:
            sz = struct.unpack('>I', data[pos:pos+4])[0]
            pos += 4
            cur = {'type': htype, 'data': bytearray(sz * 4), 'relocs': []}
            hunks.append(cur)
        elif htype == 0x3ec:
            while True:
                cnt = struct.unpack('>I', data[pos:pos+4])[0]
                pos += 4
                if cnt == 0:
                    break
                target = struct.unpack('>I', data[pos:pos+4])[0]
                pos += 4
                offs = [struct.unpack('>I', data[pos+i*4:pos+(i+1)*4])[0] for i in range(cnt)]
                pos += cnt * 4
                cur['relocs'].append((target, offs))
        elif htype == 0x3f2:
            pass
    return sizes, hunks


def run_trace(fn, subsong=0, num_ticks=300):
    d = open(os.path.join(BASE, fn), 'rb').read()
    sizes, hh = parse_hunks(d)
    h0, h1 = hh[0], hh[1]

    h0_data = bytearray(h0['data'])
    h1_data = bytearray(h1['data'])
    if sizes[1] * 4 > len(h1_data):
        h1_data.extend(b'\x00' * (sizes[1] * 4 - len(h1_data)))
    bases = [H0_BASE, H1_BASE]
    for hk_data, hk in [(h0_data, h0), (h1_data, h1)]:
        for tgt, offs in hk['relocs']:
            for o in offs:
                val = struct.unpack('>I', hk_data[o:o+4])[0]
                struct.pack_into('>I', hk_data, o, val + bases[tgt])

    h1_offs = [struct.unpack('>I', h0['data'][o:o+4])[0] for tgt, offs in h0['relocs'] if tgt == 1 for o in offs]
    b = h1_offs[2]
    vol_off = h1_offs[6]
    a6_base = H1_BASE + b + 0x168

    h1b = bytes(h1['data'])
    disp_samp = struct.unpack('>h', h1b[b+10:b+12])[0]
    samp_start = b + 10 + disp_samp
    names = []
    p = 0
    while p < b and h1b[p] != 0:
        end = h1b.index(0, p)
        names.append(h1b[p:end].decode('latin1'))
        p = end + 1

    sizes_by_idx = {}
    p = samp_start
    while p + 0x1c <= len(h1b) and struct.unpack('>I', h1b[p:p+4])[0] != 0:
        idx = struct.unpack('>I', h1b[p+0x12:p+0x16])[0]
        wlen = struct.unpack('>H', h1b[p+0x16:p+0x18])[0]
        sizes_by_idx[idx] = max(sizes_by_idx.get(idx, 0), wlen * 2)
        p += 0x1c

    mu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, cpu=UC_CPU_M68K_M68000)
    mu.mem_map(0x000000, 0x200000)
    mu.mem_map(0xDF0000, 0x020000)
    mu.mem_write(H0_BASE, bytes(h0_data))
    mu.mem_write(H1_BASE, bytes(h1_data))
    mu.mem_write(H0_BASE + 0x10a, struct.pack('>I', DTG_BASE))
    mu.mem_write(DTG_BASE + 0x5c, struct.pack('>I', STUB_SONGEND))
    mu.mem_write(DTG_BASE + 0x64, struct.pack('>I', STUB_SETTIMER))
    mu.mem_write(DTG_BASE + 0x68, struct.pack('>I', STUB_WAITDMA))
    mu.mem_write(STUB_SONGEND, b'\x4e\x75')
    mu.mem_write(STUB_SETTIMER, b'\x4e\x75')
    mu.mem_write(STUB_WAITDMA, b'\x4e\x75')
    mu.mem_write(H1_BASE + vol_off, struct.pack('>H', 64))

    cur_addr = SAMPLE_BASE
    addr_by_idx = {}
    for idx in range(50):
        addr_by_idx[idx] = cur_addr
        sz = sizes_by_idx.get(idx, 0)
        if sz > 0 and idx < len(names):
            nl = names[idx].lower()
            actual = instr_lower.get(nl) or instr_lower.get(nl + '.x') or (instr_lower.get(nl[:-2]) if nl.endswith('.x') else None)
            if actual:
                sdata = bytearray(open(os.path.join(INSTR_DIR, actual), 'rb').read()[:sz])
                if len(sdata) >= 4:
                    sdata[0:4] = b'\x00\x00\x00\x00'
                mu.mem_write(cur_addr, bytes(sdata))
        cur_addr += sz

    p = samp_start
    while p + 0x1c <= len(h1b) and struct.unpack('>I', h1b[p:p+4])[0] != 0:
        idx = struct.unpack('>I', h1b[p+0x12:p+0x16])[0]
        mu.mem_write(H1_BASE + p + 0x12, struct.pack('>I', addr_by_idx.get(idx, SAMPLE_BASE)))
        p += 0x1c

    # Clear voice area located via 45ee <u16> in InitSound
    init_slice = h1b[b + 0x19a:b + 0x1d0]
    voice_off = 0xa92
    pos_45ee = init_slice.find(b'\x45\xee')
    if pos_45ee != -1:
        voice_off = struct.unpack('>H', init_slice[pos_45ee+2:pos_45ee+4])[0]
    mu.mem_write(a6_base + voice_off, b'\x00' * 0x6e8)

    events = []

    def hook_paula(uc, access, address, size, value, user_data):
        mask = (1 << (size * 8)) - 1
        events.append(['W', address, size, value & mask])

    def hook_stubs(uc, address, size, user_data):
        if address == STUB_SONGEND:
            events.append(['SONGEND'])
        elif address == STUB_SETTIMER:
            tv = struct.unpack('>H', uc.mem_read(DTG_BASE + 0x36, 2))[0]
            events.append(['SETTIMER', tv])
        elif address == STUB_WAITDMA:
            events.append(['WAITDMA'])

    mu.hook_add(UC_HOOK_MEM_WRITE, hook_paula, begin=0xDFF000, end=0xDFF1FF)
    mu.hook_add(UC_HOOK_CODE, hook_stubs, begin=STUB_SONGEND, end=STUB_WAITDMA + 2)

    mu.reg_write(UC_M68K_REG_A7, SP - 4)
    mu.mem_write(SP - 4, struct.pack('>I', RET_ADDR))
    mu.reg_write(UC_M68K_REG_D0, subsong)
    mu.emu_start(H1_BASE + b + 0x19a, RET_ADDR, count=250000)

    for _ in range(num_ticks):
        mu.reg_write(UC_M68K_REG_A7, SP - 4)
        mu.mem_write(SP - 4, struct.pack('>I', RET_ADDR))
        mu.emu_start(H1_BASE + b + 0x292, RET_ADDR, count=250000)

    return events


def main():
    os.makedirs(r'C:\Users\enzoc\.gemini\antigravity\brain\37aa19fa-c952-452d-b2ee-878941b49319\scratch', exist_ok=True)
    out = []
    for fn, sub in TEST_CASES:
        ev = run_trace(fn, sub, 300)
        out.append({'file': fn, 'subsong': sub, 'events': ev})
        print(f'Traced {fn} sub={sub}: {len(ev)} events')
    out_path = r'C:\Users\enzoc\.gemini\antigravity\brain\37aa19fa-c952-452d-b2ee-878941b49319\scratch\unicorn_traces.json'
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f)
    print('Wrote', out_path)


if __name__ == '__main__':
    main()
