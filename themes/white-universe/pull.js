// 吸力。整個畫面只有一條規則：遠的東西直直往洞掉，越近越快，靠近了才被甩成圈。
// 要調強弱只改這兩個數字：PULL 是平常放著，RUSH 是換頁。1 是第五輪定的樣子，.7 收斂一點，1.3 更狠。
export const PULL = 1, RUSH = 1;
// 墨環：K 是線有多繞（離洞 r 個 M 的地方，繞的速度是掉的 K / r 倍），W 是掉得多快，L 是花紋多短。洞小的那一頁，一樣的點數是更多個 M，所以數字比較大
export const law = gal => gal ? { K: 30 / Math.sqrt(PULL), W: 42 * PULL, L: .075 } : { K: 14 / Math.sqrt(PULL), W: 22 * PULL, L: .15 };
export const fall = (r, l) => l.W * Math.max(r, 2.5) ** -1.5, spin = (r, l) => Math.min(9, l.W * l.K * Math.max(r, 3) ** -2.5), lane = (a, r, l) => a - l.K / Math.max(r, 2);      // 每秒往裡掉幾成、每秒轉幾弧度、角度 a 離洞 r 的東西在哪一條線上（順著掉，這個數字不會變）
// 字、墨、白纖維走的線：從很遠掉到離洞 r 的地方，總共轉了多少。H 是從多近開始甩
export const TWIST = 3.3, near = M => M * 5.2 + 30, wound = (r, H) => H / (r + .25 * H);
export const WOUND = `float wound(float r,float H){return H/(r+.25*H);}
`;
