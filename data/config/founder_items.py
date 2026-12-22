"""창업자가 파는 제품·서비스의 종류 — 창업자 경로(2026-12-22)의 「무엇을 파나요」 선택지.

분야(`business_fit.INDUSTRIES` 12종) 하나를 고른 창업자에게 그 안의 품목을 하나 묻는다. 품목마다 상가정보 소분류 코드를 달아
서울 상권 81곳의 같은 품목 가게를 센다(`data/pipelines/build_founder_items.py` → `gold/platform_founder_items.json`).

## 묶은 규칙
- **셀 수 있는 것만** — 코드가 없는 품목(공연장 · 무인사진관 등)은 싣지 않는다. 화면의 「목록에 없어요」로 간다. 비슷한 품목으로 대신 세지 않는다.
- 코드는 품목끼리 겹치지 않는다(`data/tests/test_founder_items.py`).
- **예시는 가게 이름으로 확인했다**(2026-12-22 · 상가정보의 서로 다른 가게 259,426곳). 분류 이름에 있는 낱말이거나, 그 낱말이 든 가게가 이
  품목에 가장 많이 실린 것만 적었다. 그래서 상식과 다른 자리가 있다: 「돈까스」 75%는 양식(경양식) · 「이자카야」 63%는 일식 · 「속눈썹」 68%는
  피부관리 · 「영어」 76%는 교과 학원(그래서 외국어 학원과 묶었다) · 「아이스크림」 72%는 슈퍼(무인 할인점)에 실려 있다. 상가정보가 「펜션」이라
  부르는 4,004곳은 게스트하우스 · 민박이라 이름을 그렇게 적었다.

`key` 는 이 표 안에서만 쓴다 — `industry_details.py`(세부 업종 45종)와는 묶음이 달라 열쇠 모양도 다르게(하이픈) 했다.
"""
from __future__ import annotations


def _item(industry: str, name: str, label: str, hint: str, *codes: str) -> dict:
    return {"key": f"{industry}-{name}", "industry": industry, "label": label, "hint": hint, "codes": list(codes)}


ITEMS = [
    _item("cafe", "coffee", "커피·음료", "디저트 카페", "I21201"),
    _item("cafe", "bakery", "빵·케이크", "베이커리, 도넛", "I21001"),
    _item("cafe", "icecream", "아이스크림·빙수", "젤라또", "I21008"),

    _item("restaurant", "korean", "한식·국밥·국수", "백반, 찌개, 냉면", "I20101", "I20102", "I20104", "I20105", "I20106", "I20199"),
    _item("restaurant", "meat", "고기·족발·곱창", "삼겹살, 닭갈비, 보쌈", "I20103", "I20107", "I20108", "I20109", "I20110"),
    _item("restaurant", "western", "양식·세계음식", "파스타, 돈까스, 쌀국수", "I20401", "I20402", "I20499", "I20501", "I20599"),
    _item("restaurant", "japanese", "일식·초밥", "라멘, 이자카야", "I20301", "I20302", "I20303", "I20399"),
    _item("restaurant", "snack", "분식·김밥·떡", "떡볶이, 만두", "I21007", "I21002", "I21099"),
    _item("restaurant", "chinese", "중식·마라", "짬뽕, 훠궈, 양꼬치", "I20201", "I20202"),
    _item("restaurant", "fastfood", "피자·버거·샌드위치", "토스트, 샐러드", "I21003", "I21004", "I21005"),
    _item("restaurant", "chicken", "치킨", "통닭", "I21006"),
    _item("restaurant", "seafood", "횟집·해산물", "조개, 장어, 아구찜", "I20111", "I20112"),

    _item("bar", "cooking", "요리주점", "포차", "I21104"),
    _item("bar", "beer", "맥주집", "호프", "I21103"),
    _item("bar", "nightlife", "유흥주점", "", "I21101", "I21102"),

    _item("beauty", "hair", "미용실", "헤어숍, 바버숍", "S20701"),
    _item("beauty", "skin", "피부관리", "에스테틱, 왁싱, 속눈썹", "S20702"),
    _item("beauty", "nail", "네일", "", "S20703"),
    _item("beauty", "body", "마사지·체형 관리", "", "S20802", "S20803"),

    _item("clinic", "skin", "피부과·성형외과", "비뇨기과", "Q10204", "Q10208"),
    _item("clinic", "dental", "치과", "", "Q10210", "Q10103"),
    _item("clinic", "oriental", "한의원", "", "Q10211"),
    _item("clinic", "internal", "내과·소아과·이비인후과", "", "Q10201", "Q10206"),
    _item("clinic", "surgery", "외과", "정형외과", "Q10202"),
    _item("clinic", "mind", "정신과·신경과", "", "Q10203"),
    _item("clinic", "women", "산부인과", "", "Q10207"),
    _item("clinic", "eye", "안과", "", "Q10205"),
    _item("clinic", "other", "그 밖의 의원", "통증의학과, 재활의학과, 가정의학과", "Q10209", "Q10102", "Q10212"),

    _item("pharmacy", "drug", "약국", "", "G21501"),
    _item("pharmacy", "health", "건강식품", "", "G20508"),
    _item("pharmacy", "device", "의료기기", "", "G21502"),

    _item("convenience", "store", "편의점", "", "G20405"),
    _item("convenience", "repair", "수선·수리", "옷, 구두, 컴퓨터", "S20101", "S20201", "S20501", "S20601", "S20602", "S20603", "S20699"),
    _item("convenience", "fresh", "반찬·정육·과일", "수산물, 건어물", "G20503", "G20504", "G20505", "G20506", "G20509"),
    _item("convenience", "mart", "슈퍼·마트", "무인 아이스크림 할인점", "G20404"),
    _item("convenience", "goods", "생활용품·문구", "주방용품", "G20499", "G21202", "G21302", "G21306"),
    _item("convenience", "flower", "꽃집", "화원", "G21901"),
    _item("convenience", "laundry", "세탁·빨래방", "", "S20901", "S20902"),
    _item("convenience", "phone", "휴대폰 판매", "", "G20802"),
    _item("convenience", "pet", "반려동물 용품", "", "G22001"),

    _item("fashion", "clothes", "옷", "여성복, 남성복, 아동복", "G20901", "G20902", "G20903", "G20905"),
    _item("fashion", "cosmetics", "화장품", "", "G21503"),
    _item("fashion", "jewelry", "시계·귀금속", "주얼리, 금거래소", "G21701"),
    _item("fashion", "accessories", "액세서리·잡화", "모자, 양말", "G20907"),
    _item("fashion", "shoes", "신발", "", "G20910"),
    _item("fashion", "glasses", "안경", "", "G21602"),
    _item("fashion", "bags", "가방", "", "G20911"),
    _item("fashion", "sports", "운동용품", "", "G21304"),

    _item("education", "academic", "교과·입시·외국어 학원", "영어, 수학, 논술", "P10501", "P10615"),
    _item("education", "vocational", "직업·기술 학원", "미용, 제과제빵", "P10617", "P10625", "P10627"),
    _item("education", "consulting", "교육 컨설팅", "", "P10701"),
    _item("education", "music", "음악 학원", "피아노, 실용음악", "P10609"),
    _item("education", "arts", "댄스·예체능 교실", "발레, 무용, 연기", "P10605", "P10613"),
    _item("education", "study", "스터디카페·독서실", "", "R10202"),
    _item("education", "art", "미술 학원", "", "P10611"),
    _item("education", "martial", "태권도·무술", "검도, 주짓수, 복싱", "P10601"),

    _item("fitness", "karaoke", "노래방", "코인노래방", "R10407"),
    _item("fitness", "studio", "요가·필라테스", "", "P10603"),
    _item("fitness", "gym", "헬스장", "PT, 크로스핏", "R10307"),
    _item("fitness", "arcade", "오락실·게임장", "인형뽑기, 보드게임", "R10404", "R10405"),
    _item("fitness", "billiards", "당구장", "", "R10310"),
    _item("fitness", "ball", "테니스·탁구·볼링", "", "R10309", "R10312", "R10313", "R10314"),
    _item("fitness", "golf", "골프 연습장", "스크린골프", "R10311"),
    _item("fitness", "pc", "PC방", "", "R10406"),

    _item("lodging", "guesthouse", "게스트하우스·민박", "", "I10103"),
    _item("lodging", "monthly", "고시원·원룸텔", "", "I10201"),
    _item("lodging", "motel", "모텔·여관", "", "I10102"),
    _item("lodging", "hotel", "호텔", "", "I10101"),

    _item("culture", "event", "전시·행사 대행", "이벤트 기획", "N10802"),
    _item("culture", "gallery", "갤러리·화랑", "", "G21801"),
    _item("culture", "souvenir", "기념품·공예품", "", "G21802"),
    _item("culture", "book", "서점", "동네 책방", "G21301"),
    _item("culture", "music", "악기·음반", "", "G21203", "G21303"),
]
