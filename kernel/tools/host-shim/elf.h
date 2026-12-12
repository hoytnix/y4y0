/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * Minimal <elf.h> for the kernel's host tools (scripts/mod, recordmcount,
 * insert-sys-cert) on macOS, which ships no ELF header. Only the types and
 * constants those tools use, extracted from glibc's elf.h and the kernel's
 * arch Elf headers (R_ARM_THM_CALL, R_LARCH_*); values follow the ELF gABI.
 * env.sh points HOSTCC at this directory on Darwin (see use_real_host_tools).
 */
#ifndef _ELF_H
#define _ELF_H

#ifdef __cplusplus
extern "C" {
#endif

#include <stdint.h>

typedef unsigned char Elf64_Byte;
typedef int32_t Elf32_Sxword;
typedef int64_t Elf64_Sxword;

typedef uint32_t Elf32_Addr;

typedef uint16_t Elf32_Half;

typedef uint32_t Elf32_Off;

typedef uint32_t Elf32_Word;

typedef	int32_t  Elf32_Sword;

typedef uint64_t Elf32_Xword;

typedef uint64_t Elf64_Addr;

typedef uint16_t Elf64_Half;

typedef uint64_t Elf64_Off;

typedef uint32_t Elf64_Word;

typedef	int32_t  Elf64_Sword;

typedef uint64_t Elf64_Xword;

typedef uint16_t Elf32_Section;

typedef uint16_t Elf64_Section;
#define EI_NIDENT (16)

typedef struct {
  unsigned char	e_ident[EI_NIDENT];
  Elf32_Half	e_type;
  Elf32_Half	e_machine;
  Elf32_Word	e_version;
  Elf32_Addr	e_entry;
  Elf32_Off	e_phoff;
  Elf32_Off	e_shoff;
  Elf32_Word	e_flags;
  Elf32_Half	e_ehsize;
  Elf32_Half	e_phentsize;
  Elf32_Half	e_phnum;
  Elf32_Half	e_shentsize;
  Elf32_Half	e_shnum;
  Elf32_Half	e_shstrndx;
} Elf32_Ehdr;

typedef struct {
  Elf32_Word	p_type;
  Elf32_Off	p_offset;
  Elf32_Addr	p_vaddr;
  Elf32_Addr	p_paddr;
  Elf32_Word	p_filesz;
  Elf32_Word	p_memsz;
  Elf32_Word	p_flags;
  Elf32_Word	p_align;
} Elf32_Phdr;

typedef struct {
  Elf32_Addr	r_offset;
  Elf32_Word	r_info;
} Elf32_Rel;

typedef struct {
  Elf32_Addr	r_offset;
  Elf32_Word	r_info;
  Elf32_Sword	r_addend;
} Elf32_Rela;

typedef struct {
  Elf32_Word	sh_name;
  Elf32_Word	sh_type;
  Elf32_Word	sh_flags;
  Elf32_Addr	sh_addr;
  Elf32_Off	sh_offset;
  Elf32_Word	sh_size;
  Elf32_Word	sh_link;
  Elf32_Word	sh_info;
  Elf32_Word	sh_addralign;
  Elf32_Word	sh_entsize;
} Elf32_Shdr;

typedef struct {
  Elf32_Word	st_name;
  Elf32_Addr	st_value;
  Elf32_Word	st_size;
  unsigned char	st_info;
  unsigned char	st_other;
  Elf32_Section	st_shndx;
} Elf32_Sym;

typedef struct {
  unsigned char	e_ident[EI_NIDENT];
  Elf64_Half	e_type;
  Elf64_Half	e_machine;
  Elf64_Word	e_version;
  Elf64_Addr	e_entry;
  Elf64_Off	e_phoff;
  Elf64_Off	e_shoff;
  Elf64_Word	e_flags;
  Elf64_Half	e_ehsize;
  Elf64_Half	e_phentsize;
  Elf64_Half	e_phnum;
  Elf64_Half	e_shentsize;
  Elf64_Half	e_shnum;
  Elf64_Half	e_shstrndx;
} Elf64_Ehdr;

typedef struct {
  Elf64_Word	p_type;
  Elf64_Word	p_flags;
  Elf64_Off	p_offset;
  Elf64_Addr	p_vaddr;
  Elf64_Addr	p_paddr;
  Elf64_Xword	p_filesz;
  Elf64_Xword	p_memsz;
  Elf64_Xword	p_align;
} Elf64_Phdr;

typedef struct {
  Elf64_Addr	r_offset;
  Elf64_Xword	r_info;
} Elf64_Rel;

typedef struct {
  Elf64_Addr	r_offset;
  Elf64_Xword	r_info;
  Elf64_Sxword	r_addend;
} Elf64_Rela;

typedef struct {
  Elf64_Word	sh_name;
  Elf64_Word	sh_type;
  Elf64_Xword	sh_flags;
  Elf64_Addr	sh_addr;
  Elf64_Off	sh_offset;
  Elf64_Xword	sh_size;
  Elf64_Word	sh_link;
  Elf64_Word	sh_info;
  Elf64_Xword	sh_addralign;
  Elf64_Xword	sh_entsize;
} Elf64_Shdr;

typedef struct {
  Elf64_Word	st_name;
  unsigned char	st_info;
  unsigned char st_other;
  Elf64_Section	st_shndx;
  Elf64_Addr	st_value;
  Elf64_Xword	st_size;
} Elf64_Sym;

#define EI_CLASS	4

#define EI_DATA		5

#define EI_VERSION	6

#define ELFCLASSNONE	0

#define ELFCLASS32	1

#define ELFCLASS64	2

#define ELFCLASSNUM	3

#define ELFDATANONE	0

#define ELFDATA2LSB	1

#define ELFDATA2MSB	2

#define ELFDATANUM	3

#define	ELFMAG		"\177ELF"

#define ELFMAG0		0x7f

#define ELFMAG1		'E'

#define ELFMAG2		'L'

#define ELFMAG3		'F'

#define	SELFMAG		4

#define ET_NONE		0

#define ET_REL		1

#define ET_EXEC		2

#define ET_DYN		3

#define EV_NONE		0

#define EV_CURRENT	1

#define EM_ARM		40

#define EM_LOONGARCH	258

#define EM_MIPS		 8

#define EM_PARISC	15

#define EM_PPC		20

#define EM_RISCV	243

#define EM_SH		42

#define EM_SPARC	 2

#define SHT_NULL	  0

#define SHT_PROGBITS	  1

#define SHT_SYMTAB	  2

#define SHT_RELA	  4

#define SHT_REL		  9

#define SHT_NOBITS	  8

#define SHF_WRITE	     (1 << 0)

#define SHF_ALLOC	     (1 << 1)

#define SHF_EXECINSTR	     (1 << 2)

#define STB_LOCAL	0

#define STB_GLOBAL	1

#define STB_WEAK	2

#define STT_NOTYPE	0

#define STT_OBJECT	1

#define STT_FUNC	2

#define STT_SECTION	3

#define STT_LOPROC	13

#define STV_DEFAULT	0

#define R_386_NONE	   0

#define R_386_32	   1

#define R_386_PC32	   2

#define R_390_64		22

#define R_AARCH64_NONE            0

#define R_AARCH64_ABS64         257

#define R_AARCH64_CALL26	283

#define R_ARM_NONE		0

#define R_ARM_PC24		1

#define R_ARM_ABS32		2

#define R_ARM_REL32		3

#define R_ARM_CALL		28

#define R_ARM_JUMP24		29

#define R_ARM_MOVW_ABS_NC	43

#define R_ARM_MOVT_ABS		44

#define R_ARM_THM_PC8		11

#define R_ARM_THM_PC22		10

#define R_ARM_THM_JUMP24	30

#define R_ARM_THM_JUMP19	51

#define R_LARCH_NONE                        0

#define R_LARCH_32                          1

#define R_LARCH_64                          2

#define R_LARCH_RELAX                       100

#define R_LARCH_MARK_PCREL                  21

#define R_LARCH_SOP_PUSH_PCREL              22

#define R_LARCH_SOP_PUSH_PLT_PCREL          29

#define R_LARCH_SOP_PUSH_DUP                24

#define R_LARCH_SUB32                       55

#define R_LARCH_SUB64                       56

#define R_MIPS_NONE		0

#define R_MIPS_16		1

#define R_MIPS_32		2

#define R_MIPS_REL32		3

#define R_MIPS_26		4

#define R_MIPS_HI16		5

#define R_MIPS_LO16		6

#define R_MIPS_64		18

#define R_PPC_ADDR32		1

#define R_PPC64_ADDR64		38

#define R_RISCV_SUB32           39

#define	R_SH_DIR32		1

#define R_SPARC_64		32

#define R_X86_64_NONE		0

#define R_X86_64_64		1

#define ELF32_R_INFO(sym, type)		(((sym) << 8) + ((type) & 0xff))

#define ELF32_R_SYM(val)		((val) >> 8)
#define ELF32_R_TYPE(val)		((val) & 0xff)

#define ELF32_R_TYPE(val)		((val) & 0xff)
#define ELF32_R_INFO(sym, type)		(((sym) << 8) + ((type) & 0xff))

#define ELF32_ST_BIND(val)		(((unsigned char) (val)) >> 4)
#define ELF32_ST_TYPE(val)		((val) & 0xf)

#define ELF32_ST_TYPE(val)		((val) & 0xf)
#define ELF32_ST_INFO(bind, type)	(((bind) << 4) + ((type) & 0xf))

#define ELF64_R_INFO(sym,type)		((((Elf64_Xword) (sym)) << 32) + (type))

#define ELF64_R_SYM(i)			((i) >> 32)
#define ELF64_R_TYPE(i)			((i) & 0xffffffff)

#define ELF64_R_TYPE(i)			((i) & 0xffffffff)
#define ELF64_R_INFO(sym,type)		((((Elf64_Xword) (sym)) << 32) + (type))

#define ELF64_ST_BIND(val)		ELF32_ST_BIND (val)
#define ELF64_ST_TYPE(val)		ELF32_ST_TYPE (val)

#define ELF64_ST_TYPE(val)		ELF32_ST_TYPE (val)
#define ELF64_ST_INFO(bind, type)	ELF32_ST_INFO ((bind), (type))

#define EI_MAG0		0
#define EI_MAG1		1
#define EI_MAG2		2
#define EI_MAG3		3
#define SHN_UNDEF	0
#define SHN_LORESERVE	0xff00
#define SHN_LOPROC	0xff00
#define SHN_HIPROC	0xff1f
#define SHN_LOOS	0xff20
#define SHN_HIOS	0xff3f
#define SHN_ABS		0xfff1
#define SHN_COMMON	0xfff2
#define SHN_XINDEX	0xffff
#define SHN_HIRESERVE	0xffff

#define SHT_SYMTAB_SHNDX	18
#define EM_PPC64	21

#define EM_NONE		0
#define EM_M32		1
#define EM_386		3
#define EM_68K		4
#define EM_88K		5
#define EM_860		7
#define EM_S370		9
#define EM_MIPS_RS3_LE		10
#define EM_VPP500		17
#define EM_SPARC32PLUS		18
#define EM_960		19
#define EM_S390		22
#define EM_V800		36
#define EM_FR20		37
#define EM_RH32		38
#define EM_RCE		39
#define EM_FAKE_ALPHA		41
#define EM_SPARCV9		43
#define EM_TRICORE		44
#define EM_ARC		45
#define EM_H8_300		46
#define EM_H8_300H		47
#define EM_H8S		48
#define EM_H8_500		49
#define EM_IA_64		50
#define EM_MIPS_X		51
#define EM_COLDFIRE		52
#define EM_68HC12		53
#define EM_MMA		54
#define EM_PCP		55
#define EM_NCPU		56
#define EM_NDR1		57
#define EM_STARCORE		58
#define EM_ME16		59
#define EM_ST100		60
#define EM_TINYJ		61
#define EM_X86_64		62
#define EM_PDSP		63
#define EM_FX66		66
#define EM_ST9PLUS		67
#define EM_ST7		68
#define EM_68HC16		69
#define EM_68HC11		70
#define EM_68HC08		71
#define EM_68HC05		72
#define EM_SVX		73
#define EM_ST19		74
#define EM_VAX		75
#define EM_CRIS		76
#define EM_JAVELIN		77
#define EM_FIREPATH		78
#define EM_ZSP		79
#define EM_MMIX		80
#define EM_HUANY		81
#define EM_PRISM		82
#define EM_AVR		83
#define EM_FR30		84
#define EM_D10V		85
#define EM_D30V		86
#define EM_V850		87
#define EM_M32R		88
#define EM_MN10300		89
#define EM_MN10200		90
#define EM_PJ		91
#define EM_OR1K		92
#define EM_OPENRISC		92
#define EM_ARC_A5		93
#define EM_ARC_COMPACT		93
#define EM_XTENSA		94
#define EM_VIDEOCORE		95
#define EM_TMM_GPP		96
#define EM_NS32K		97
#define EM_TPC		98
#define EM_SNP1K		99
#define EM_ST200		100
#define EM_IP2K		101
#define EM_MAX		102
#define EM_CR		103
#define EM_F2MC16		104
#define EM_MSP430		105
#define EM_BLACKFIN		106
#define EM_SE_C33		107
#define EM_SEP		108
#define EM_ARCA		109
#define EM_UNICORE		110
#define EM_EXCESS		111
#define EM_DXP		112
#define EM_ALTERA_NIOS2		113
#define EM_CRX		114
#define EM_XGATE		115
#define EM_C166		116
#define EM_M16C		117
#define EM_DSPIC30F		118
#define EM_CE		119
#define EM_M32C		120
#define EM_TSK3000		131
#define EM_RS08		132
#define EM_SHARC		133
#define EM_ECOG2		134
#define EM_SCORE7		135
#define EM_DSP24		136
#define EM_VIDEOCORE3		137
#define EM_LATTICEMICO32		138
#define EM_SE_C17		139
#define EM_TI_C6000		140
#define EM_TI_C2000		141
#define EM_TI_C5500		142
#define EM_TI_ARP32		143
#define EM_TI_PRU		144
#define EM_MMDSP_PLUS		160
#define EM_CYPRESS_M8C		161
#define EM_R32C		162
#define EM_TRIMEDIA		163
#define EM_QDSP6		164
#define EM_8051		165
#define EM_STXP7X		166
#define EM_NDS32		167
#define EM_ECOG1X		168
#define EM_MAXQ30		169
#define EM_XIMO16		170
#define EM_MANIK		171
#define EM_CRAYNV2		172
#define EM_RX		173
#define EM_METAG		174
#define EM_MCST_ELBRUS		175
#define EM_ECOG16		176
#define EM_CR16		177
#define EM_ETPU		178
#define EM_SLE9X		179
#define EM_L10M		180
#define EM_K10M		181
#define EM_AARCH64		183
#define EM_AVR32		185
#define EM_STM8		186
#define EM_TILE64		187
#define EM_TILEPRO		188
#define EM_MICROBLAZE		189
#define EM_CUDA		190
#define EM_TILEGX		191
#define EM_CLOUDSHIELD		192
#define EM_COREA_1ST		193
#define EM_COREA_2ND		194
#define EM_ARC_COMPACT2		195
#define EM_OPEN8		196
#define EM_RL78		197
#define EM_VIDEOCORE5		198
#define EM_78KOR		199
#define EM_56800EX		200
#define EM_BA1		201
#define EM_BA2		202
#define EM_XCORE		203
#define EM_MCHP_PIC		204
#define EM_KM32		210
#define EM_KMX32		211
#define EM_EMX16		212
#define EM_EMX8		213
#define EM_KVARC		214
#define EM_CDP		215
#define EM_COGE		216
#define EM_COOL		217
#define EM_NORC		218
#define EM_CSR_KALIMBA		219
#define EM_Z80		220
#define EM_VISIUM		221
#define EM_FT32		222
#define EM_MOXIE		223
#define EM_AMDGPU		224
#define EM_BPF		247
#define EM_CSKY		252
#define EM_NUM		259
#define EM_ALPHA		0x9026
#define STT_FILE		4
#define STT_COMMON		5
#define STT_TLS		6
#define STT_NUM		7
#define STT_LOOS		10
#define STT_GNU_IFUNC		10
#define STT_HIOS		12
#define STT_HIPROC		15
#define STT_SPARC_REGISTER		13
#define STT_PARISC_MILLICODE		13

#define R_ARM_TARGET1		38
#define R_ARM_V4BX		40
#define R_ARM_PREL31		42
#define R_ARM_MOVW_PREL_NC		45
#define R_ARM_MOVT_PREL		46
#define R_ARM_ALU_PC_G0_NC		57
#define R_ARM_ALU_PC_G1_NC		59
#define R_ARM_LDR_PC_G2		63
#define R_ARM_THM_MOVW_ABS_NC		47
#define R_ARM_THM_MOVT_ABS		48
#define R_ARM_THM_MOVW_PREL_NC		49
#define R_ARM_THM_MOVT_PREL		50
#define R_AARCH64_ABS32		258
#define R_AARCH64_ABS16		259
#define R_AARCH64_PREL64		260
#define R_AARCH64_PREL32		261
#define R_AARCH64_PREL16		262
#define R_AARCH64_MOVW_UABS_G0		263
#define R_AARCH64_MOVW_UABS_G0_NC		264
#define R_AARCH64_MOVW_UABS_G1		265
#define R_AARCH64_MOVW_UABS_G1_NC		266
#define R_AARCH64_MOVW_UABS_G2		267
#define R_AARCH64_MOVW_UABS_G2_NC		268
#define R_AARCH64_MOVW_UABS_G3		269
#define R_AARCH64_MOVW_SABS_G0		270
#define R_AARCH64_MOVW_SABS_G1		271
#define R_AARCH64_MOVW_SABS_G2		272
#define R_AARCH64_LD_PREL_LO19		273
#define R_AARCH64_ADR_PREL_LO21		274
#define R_AARCH64_ADR_PREL_PG_HI21		275
#define R_AARCH64_ADR_PREL_PG_HI21_NC		276
#define R_AARCH64_ADD_ABS_LO12_NC		277
#define R_AARCH64_LDST8_ABS_LO12_NC		278
#define R_AARCH64_TSTBR14		279
#define R_AARCH64_CONDBR19		280
#define R_AARCH64_JUMP26		282
#define R_AARCH64_LDST16_ABS_LO12_NC		284
#define R_AARCH64_LDST32_ABS_LO12_NC		285
#define R_AARCH64_LDST64_ABS_LO12_NC		286
#define R_AARCH64_LDST128_ABS_LO12_NC		299
#define R_AARCH64_MOVW_PREL_G0		287
#define R_AARCH64_MOVW_PREL_G0_NC		288
#define R_AARCH64_MOVW_PREL_G1		289
#define R_AARCH64_MOVW_PREL_G1_NC		290
#define R_AARCH64_MOVW_PREL_G2		291
#define R_AARCH64_MOVW_PREL_G2_NC		292
#define R_AARCH64_MOVW_PREL_G3		293
#define R_AARCH64_RELATIVE		1027
#define R_LARCH_RELATIVE		3
#define R_LARCH_COPY		4
#define R_LARCH_JUMP_SLOT		5
#define R_LARCH_TLS_DTPMOD32		6
#define R_LARCH_TLS_DTPMOD64		7
#define R_LARCH_TLS_DTPREL32		8
#define R_LARCH_TLS_DTPREL64		9
#define R_LARCH_TLS_TPREL32		10
#define R_LARCH_TLS_TPREL64		11
#define R_LARCH_IRELATIVE		12
#define R_LARCH_SOP_PUSH_ABSOLUTE		23
#define R_LARCH_SOP_PUSH_GPREL		25
#define R_LARCH_SOP_PUSH_TLS_TPREL		26
#define R_LARCH_SOP_PUSH_TLS_GOT		27
#define R_LARCH_SOP_PUSH_TLS_GD		28
#define R_LARCH_SOP_ASSERT		30
#define R_LARCH_SOP_NOT		31
#define R_LARCH_SOP_SUB		32
#define R_LARCH_SOP_SL		33
#define R_LARCH_SOP_SR		34
#define R_LARCH_SOP_ADD		35
#define R_LARCH_SOP_AND		36
#define R_LARCH_SOP_IF_ELSE		37
#define R_LARCH_SOP_POP_32_S_10_5		38
#define R_LARCH_SOP_POP_32_U_10_12		39
#define R_LARCH_SOP_POP_32_S_10_12		40
#define R_LARCH_SOP_POP_32_S_10_16		41
#define R_LARCH_SOP_POP_32_S_10_16_S2		42
#define R_LARCH_SOP_POP_32_S_5_20		43
#define R_LARCH_SOP_POP_32_S_0_5_10_16_S2		44
#define R_LARCH_SOP_POP_32_S_0_10_10_16_S2		45
#define R_LARCH_SOP_POP_32_U		46
#define R_LARCH_ADD8		47
#define R_LARCH_ADD16		48
#define R_LARCH_ADD24		49
#define R_LARCH_ADD32		50
#define R_LARCH_ADD64		51
#define R_LARCH_SUB8		52
#define R_LARCH_SUB16		53
#define R_LARCH_SUB24		54
#define R_LARCH_GNU_VTINHERIT		57
#define R_LARCH_GNU_VTENTRY		58
#define R_LARCH_B16		64
#define R_LARCH_B21		65
#define R_LARCH_B26		66
#define R_LARCH_ABS_HI20		67
#define R_LARCH_ABS_LO12		68
#define R_LARCH_ABS64_LO20		69
#define R_LARCH_ABS64_HI12		70
#define R_LARCH_PCALA_HI20		71
#define R_LARCH_PCALA_LO12		72
#define R_LARCH_PCALA64_LO20		73
#define R_LARCH_PCALA64_HI12		74
#define R_LARCH_GOT_PC_HI20		75
#define R_LARCH_GOT_PC_LO12		76
#define R_LARCH_GOT64_PC_LO20		77
#define R_LARCH_GOT64_PC_HI12		78
#define R_LARCH_GOT_HI20		79
#define R_LARCH_GOT_LO12		80
#define R_LARCH_GOT64_LO20		81
#define R_LARCH_GOT64_HI12		82
#define R_LARCH_TLS_LE_HI20		83
#define R_LARCH_TLS_LE_LO12		84
#define R_LARCH_TLS_LE64_LO20		85
#define R_LARCH_TLS_LE64_HI12		86
#define R_LARCH_TLS_IE_PC_HI20		87
#define R_LARCH_TLS_IE_PC_LO12		88
#define R_LARCH_TLS_IE64_PC_LO20		89
#define R_LARCH_TLS_IE64_PC_HI12		90
#define R_LARCH_TLS_IE_HI20		91
#define R_LARCH_TLS_IE_LO12		92
#define R_LARCH_TLS_IE64_LO20		93
#define R_LARCH_TLS_IE64_HI12		94
#define R_LARCH_TLS_LD_PC_HI20		95
#define R_LARCH_TLS_LD_HI20		96
#define R_LARCH_TLS_GD_PC_HI20		97
#define R_LARCH_TLS_GD_HI20		98
#define R_LARCH_32_PCREL		99
#define R_LARCH_DELETE		101
#define R_LARCH_PCREL20_S2		103
#define R_LARCH_CFA		104
#define R_LARCH_ADD6		105
#define R_LARCH_SUB6		106
#define R_LARCH_ADD_ULEB128		107
#define R_LARCH_SUB_ULEB128		108
#define R_LARCH_64_PCREL		109
#define R_LARCH_CALL36		110
#define R_LARCH_TLS_DESC_PC_HI20		111
#define R_LARCH_TLS_DESC_PC_LO12		112
#define R_LARCH_TLS_DESC64_PC_LO20		113
#define R_LARCH_TLS_DESC64_PC_HI12		114
#define R_LARCH_TLS_DESC_HI20		115
#define R_LARCH_TLS_DESC_LO12		116
#define R_LARCH_TLS_DESC64_LO20		117
#define R_LARCH_TLS_DESC64_HI12		118
#define R_LARCH_TLS_DESC_LD		119
#define R_LARCH_TLS_DESC_CALL		120
#define R_LARCH_TLS_LE_HI20_R		121
#define R_LARCH_TLS_LE_ADD_R		122
#define R_LARCH_TLS_LE_LO12_R		123
#define R_LARCH_TLS_LD_PCREL20_S2		124
#define R_LARCH_TLS_GD_PCREL20_S2		125
#define R_LARCH_TLS_DESC_PCREL20_S2		126
#define R_LARCH_CALL30		127
#define R_LARCH_PCADD_HI20		128
#define R_LARCH_PCADD_LO12		129
#define R_LARCH_GOT_PCADD_HI20		130
#define R_LARCH_GOT_PCADD_LO12		131
#define R_LARCH_TLS_IE_PCADD_HI20		132
#define R_LARCH_TLS_IE_PCADD_LO12		133
#define R_LARCH_TLS_LD_PCADD_HI20		134
#define R_LARCH_TLS_LD_PCADD_LO12		135
#define R_LARCH_TLS_GD_PCADD_HI20		136
#define R_LARCH_TLS_GD_PCADD_LO12		137
#define R_LARCH_TLS_DESC_PCADD_HI20		138
#define R_LARCH_TLS_DESC_PCADD_LO12		139

#define R_ARM_THM_CALL		10
#define R_LARCH_MARK_LA		20
#define R_LARCH_ALIGN		102

#ifdef __cplusplus
}
#endif

#endif /* elf.h */
