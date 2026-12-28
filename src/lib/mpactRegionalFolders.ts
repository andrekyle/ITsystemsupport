export interface RegionalFolder { id: string; parent: string; name: string; path: string; kind?: 'region' | 'folder'; latitude?: number | null; longitude?: number | null; province?: string | null; location_label?: string | null }
export const MPACT_REGIONAL_FOLDERS: RegionalFolder[] = [
  {
    "id": "b0b7dec4bfe3df0e",
    "parent": "",
    "name": "Employed learners",
    "path": "Employed Learners_Mpact Operations"
  },
  {
    "id": "5ba3c1460877bdcf",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Atlantis",
    "path": "Employed Learners_Mpact Operations/Atlantis"
  },
  {
    "id": "f39e614cfc3409f6",
    "parent": "5ba3c1460877bdcf",
    "name": "Attendance Registers",
    "path": "Employed Learners_Mpact Operations/Atlantis/Attendance Registers"
  },
  {
    "id": "039a4bc777c1a4d4",
    "parent": "5ba3c1460877bdcf",
    "name": "Trainees Data",
    "path": "Employed Learners_Mpact Operations/Atlantis/Trainees Data"
  },
  {
    "id": "867834918801f80a",
    "parent": "039a4bc777c1a4d4",
    "name": "Lucky Nkuna",
    "path": "Employed Learners_Mpact Operations/Atlantis/Trainees Data/Lucky Nkuna"
  },
  {
    "id": "a13afa6d7c8af32b",
    "parent": "039a4bc777c1a4d4",
    "name": "Zizipho Magalela",
    "path": "Employed Learners_Mpact Operations/Atlantis/Trainees Data/Zizipho Magalela"
  },
  {
    "id": "c0a14c831e37eac2",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Brakpan",
    "path": "Employed Learners_Mpact Operations/Brakpan"
  },
  {
    "id": "dc3d51859c2cefa9",
    "parent": "c0a14c831e37eac2",
    "name": "Trainees Data",
    "path": "Employed Learners_Mpact Operations/Brakpan/Trainees Data"
  },
  {
    "id": "69404adc1bcd6309",
    "parent": "dc3d51859c2cefa9",
    "name": "Justin Muir",
    "path": "Employed Learners_Mpact Operations/Brakpan/Trainees Data/Justin Muir"
  },
  {
    "id": "596b65d6cceed535",
    "parent": "dc3d51859c2cefa9",
    "name": "Mbalenhle Dlamini",
    "path": "Employed Learners_Mpact Operations/Brakpan/Trainees Data/Mbalenhle Dlamini"
  },
  {
    "id": "77c19681a18a2f0d",
    "parent": "b0b7dec4bfe3df0e",
    "name": "East London",
    "path": "Employed Learners_Mpact Operations/East London"
  },
  {
    "id": "ca113268ad56aa48",
    "parent": "77c19681a18a2f0d",
    "name": "Trainee Data",
    "path": "Employed Learners_Mpact Operations/East London/Trainee Data"
  },
  {
    "id": "008c88a1c1826dca",
    "parent": "ca113268ad56aa48",
    "name": "Mzukisi Krwala",
    "path": "Employed Learners_Mpact Operations/East London/Trainee Data/Mzukisi Krwala"
  },
  {
    "id": "2e3c9f1e6f143e88",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Felixton",
    "path": "Employed Learners_Mpact Operations/Felixton"
  },
  {
    "id": "fa53022d1e43bd50",
    "parent": "2e3c9f1e6f143e88",
    "name": "Trainees Data",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data"
  },
  {
    "id": "91f37004407fd6a8",
    "parent": "fa53022d1e43bd50",
    "name": "Andre Mudaly",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Andre Mudaly"
  },
  {
    "id": "0cdb55437547cbb7",
    "parent": "fa53022d1e43bd50",
    "name": "Mahlogonolo Mafela",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Mahlogonolo Mafela"
  },
  {
    "id": "f112b436e9e9b3ac",
    "parent": "fa53022d1e43bd50",
    "name": "Mhlanganyelwa Mngadi",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Mhlanganyelwa Mngadi"
  },
  {
    "id": "f0333d634e3589ba",
    "parent": "fa53022d1e43bd50",
    "name": "Nokuthula Chonco",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Nokuthula Chonco"
  },
  {
    "id": "85cacb5538b4e450",
    "parent": "fa53022d1e43bd50",
    "name": "Rylee Venketese",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Rylee Venketese"
  },
  {
    "id": "93191ed63b15e685",
    "parent": "fa53022d1e43bd50",
    "name": "Sonja Boshoff",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Sonja Boshoff"
  },
  {
    "id": "df9634c65acbc2f5",
    "parent": "fa53022d1e43bd50",
    "name": "Vinogran Naicker",
    "path": "Employed Learners_Mpact Operations/Felixton/Trainees Data/Vinogran Naicker"
  },
  {
    "id": "da7e96703d322f23",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Mkhondo",
    "path": "Employed Learners_Mpact Operations/Mkhondo"
  },
  {
    "id": "0bdd4edb4ece6284",
    "parent": "da7e96703d322f23",
    "name": "Mkhondo Attendance Registers",
    "path": "Employed Learners_Mpact Operations/Mkhondo/Mkhondo Attendance Registers"
  },
  {
    "id": "e59140c490214c3f",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Pinetown",
    "path": "Employed Learners_Mpact Operations/Pinetown"
  },
  {
    "id": "b53ef5fcff2725f6",
    "parent": "e59140c490214c3f",
    "name": "Pinetown_Attendance Registers",
    "path": "Employed Learners_Mpact Operations/Pinetown/Pinetown_Attendance Registers"
  },
  {
    "id": "e6f25ad5c229e4fc",
    "parent": "e59140c490214c3f",
    "name": "Trainees Data",
    "path": "Employed Learners_Mpact Operations/Pinetown/Trainees Data"
  },
  {
    "id": "911605a46f4daa3d",
    "parent": "e6f25ad5c229e4fc",
    "name": "Lungile Ndlovu",
    "path": "Employed Learners_Mpact Operations/Pinetown/Trainees Data/Lungile Ndlovu"
  },
  {
    "id": "dc5ba8bb7b2a96a5",
    "parent": "e6f25ad5c229e4fc",
    "name": "Sthembiso Myeza",
    "path": "Employed Learners_Mpact Operations/Pinetown/Trainees Data/Sthembiso Myeza"
  },
  {
    "id": "ce9530348c1d2d44",
    "parent": "e6f25ad5c229e4fc",
    "name": "Thabisile Mfeka",
    "path": "Employed Learners_Mpact Operations/Pinetown/Trainees Data/Thabisile Mfeka"
  },
  {
    "id": "18b4d800e8f4ebb0",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Port Elizabeth",
    "path": "Employed Learners_Mpact Operations/Port Elizabeth"
  },
  {
    "id": "82d0e62b80a8e48f",
    "parent": "18b4d800e8f4ebb0",
    "name": "Trainee Data",
    "path": "Employed Learners_Mpact Operations/Port Elizabeth/Trainee Data"
  },
  {
    "id": "76d7ef08ea2d3212",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Springs",
    "path": "Employed Learners_Mpact Operations/Springs"
  },
  {
    "id": "a34b27755a67dc4d",
    "parent": "76d7ef08ea2d3212",
    "name": "Bongani Ngwenya",
    "path": "Employed Learners_Mpact Operations/Springs/Bongani Ngwenya"
  },
  {
    "id": "aae66fe44bff3d3e",
    "parent": "76d7ef08ea2d3212",
    "name": "Eugen Mphele",
    "path": "Employed Learners_Mpact Operations/Springs/Eugen Mphele"
  },
  {
    "id": "aa0153da8d833263",
    "parent": "76d7ef08ea2d3212",
    "name": "Tony Madikgwe",
    "path": "Employed Learners_Mpact Operations/Springs/Tony Madikgwe"
  },
  {
    "id": "aa2ce197771a4cd0",
    "parent": "76d7ef08ea2d3212",
    "name": "Zanele Chuma",
    "path": "Employed Learners_Mpact Operations/Springs/Zanele Chuma"
  },
  {
    "id": "06be2ddc0a5f878c",
    "parent": "b0b7dec4bfe3df0e",
    "name": "Wadeville",
    "path": "Employed Learners_Mpact Operations/Wadeville"
  },
  {
    "id": "de5a0b603ad62520",
    "parent": "06be2ddc0a5f878c",
    "name": "Boitumelo Monare",
    "path": "Employed Learners_Mpact Operations/Wadeville/Boitumelo Monare"
  },
  {
    "id": "b5b01f49fd6194ad",
    "parent": "06be2ddc0a5f878c",
    "name": "Milton Lukhele",
    "path": "Employed Learners_Mpact Operations/Wadeville/Milton Lukhele"
  },
  {
    "id": "d5512ce4f0e01770",
    "parent": "",
    "name": "Unemployed learners",
    "path": "Unemplyed Learners_Mpact Operations"
  },
  {
    "id": "cbcd67ccb897cab0",
    "parent": "d5512ce4f0e01770",
    "name": "Fina Nkuna",
    "path": "Unemplyed Learners_Mpact Operations/Fina Nkuna"
  },
  {
    "id": "dedde9182666e225",
    "parent": "d5512ce4f0e01770",
    "name": "Jabulani Vilakazi",
    "path": "Unemplyed Learners_Mpact Operations/Jabulani Vilakazi"
  },
  {
    "id": "972da8ec85de0e12",
    "parent": "d5512ce4f0e01770",
    "name": "Khalipha Mtonga",
    "path": "Unemplyed Learners_Mpact Operations/Khalipha Mtonga"
  },
  {
    "id": "a79037a36c0e74a5",
    "parent": "d5512ce4f0e01770",
    "name": "Mihlali Mbongwana",
    "path": "Unemplyed Learners_Mpact Operations/Mihlali Mbongwana"
  },
  {
    "id": "95c643f0875e6bf4",
    "parent": "d5512ce4f0e01770",
    "name": "Mpho Selepe",
    "path": "Unemplyed Learners_Mpact Operations/Mpho Selepe"
  },
  {
    "id": "daf2b361f7adfcf4",
    "parent": "d5512ce4f0e01770",
    "name": "Nokwanda Maduna",
    "path": "Unemplyed Learners_Mpact Operations/Nokwanda Maduna"
  },
  {
    "id": "bad4480e19e62f0a",
    "parent": "d5512ce4f0e01770",
    "name": "Rebecca Tsotetsi",
    "path": "Unemplyed Learners_Mpact Operations/Rebecca Tsotetsi"
  },
  {
    "id": "57c7de34eddb6cfc",
    "parent": "d5512ce4f0e01770",
    "name": "Samukelisiwe Nxumalo",
    "path": "Unemplyed Learners_Mpact Operations/Samukelisiwe Nxumalo"
  },
  {
    "id": "5407763f2b601f72",
    "parent": "d5512ce4f0e01770",
    "name": "Simphiwe Mgoco",
    "path": "Unemplyed Learners_Mpact Operations/Simphiwe Mgoco"
  },
  {
    "id": "3a9e4f75939fc254",
    "parent": "d5512ce4f0e01770",
    "name": "Sinenhlanhla Nkabinde",
    "path": "Unemplyed Learners_Mpact Operations/Sinenhlanhla Nkabinde"
  },
  {
    "id": "914ad14595d14a93",
    "parent": "d5512ce4f0e01770",
    "name": "Tony Ramoshaba",
    "path": "Unemplyed Learners_Mpact Operations/Tony Ramoshaba"
  },
  {
    "id": "129376f572f3a705",
    "parent": "d5512ce4f0e01770",
    "name": "Tshepiso Mafeka",
    "path": "Unemplyed Learners_Mpact Operations/Tshepiso Mafeka"
  },
  {
    "id": "ed3378d7d8c2b708",
    "parent": "d5512ce4f0e01770",
    "name": "Tshepo Moloi",
    "path": "Unemplyed Learners_Mpact Operations/Tshepo Moloi"
  },
  {
    "id": "663bb6bdf97866aa",
    "parent": "d5512ce4f0e01770",
    "name": "Vuleteri Mabasa",
    "path": "Unemplyed Learners_Mpact Operations/Vuleteri Mabasa"
  },
  {
    "id": "e1631b68fdb54c15",
    "parent": "d5512ce4f0e01770",
    "name": "Yonela Nyikiza",
    "path": "Unemplyed Learners_Mpact Operations/Yonela Nyikiza"
  }
];
