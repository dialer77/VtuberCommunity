# 공유 카드(OG 이미지) 글꼴

`ImageResponse`(Satori)는 woff2 와 가변 글꼴을 못 읽어서, 사이트 글꼴 `src/app/fonts/PretendardVariable.woff2` 로 정적 TTF 두 개를 만들어 둔다.

| 파일 | 굵기 | 크기 |
| --- | --- | --- |
| `VmoaCardSans-Medium.ttf` | 500 | 약 500KB |
| `VmoaCardSans-ExtraBold.ttf` | 800 | 약 510KB |

- 남긴 글자: 영문·숫자·라틴-1, 일반 문장부호·화살표·도형 일부, 한글 호환 자모, **KS X 1001 한글 2,350자**, 전각 영숫자. 힌팅 제거.
- 여기 없는 글자(드문 한글 `똠`·`뷁` 등, 일본어·한자)는 `next/og` 가 그 글자만 구글 Noto Sans KR 등에서 받아 채운다(보통 굵기). 받지 못해도 이미지는 만들어진다.
- 라이선스: Pretendard 는 SIL Open Font License 1.1 (`OFL.txt`). 'Pretendard' 가 예약 글꼴 이름(RFN)이라 서브셋(수정본)은 글꼴 이름을 **VMOA Card Sans** 로 바꿨다. 서버에서 이미지를 그릴 때만 쓰고 글꼴 파일 자체는 내려보내지 않는다.

## 다시 만들기

Python + `pip install fonttools brotli` 후:

1. `fontTools.varLib.instancer.instantiateVariableFont(font, {"wght": 500 | 800})` 로 정적 굵기 만들기
2. `fontTools.subset` 으로 위 글자만 남기기 (`layout_features = kern, liga, calt`, `hinting = False`)
3. name 테이블 1·3·4·6·16·17 을 `VMOA Card Sans` 로 바꾸기 (RFN)
