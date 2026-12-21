// WeatherCG-LLM.exe — Codex 가 켜는 작은 다리. MCP(표준 입출력, 한 줄 = JSON 하나) ↔ 켜져 있는 날씨 CG 앱(이름 있는 파이프).
// 왜 따로 만든 exe 인가: 앱 exe(날씨 CG.exe)를 다리로 쓰면 Codex 가 켜져 있는 동안 앱 프로세스가 남아 있는 것이 되어 앱 업데이트가 막힌다
// (업데이트 진행 창은 같은 exe 가 하나도 없을 때까지 기다린다). 회사 PC 에는 Node 가 없고 PowerShell 은 실행 정책에 막힌다.
//
// 이 exe 는 사용자 데이터 폴더(<userData>\llm\)에 복사해 두고 Codex 설정에 그 자리를 적는다. 같은 폴더의 파일만 읽는다(쓰지 않음):
//   mcp-init.json   initialize 답(@PV@ = 클라이언트가 말한 프로토콜 판)      mcp-tools.json  tools/list 답의 tools 배열
//   link.json       { pipe, token } — 앱이 켜져 있고 연결을 켜 둔 때만 있다
// 파이프: 연결 하나 = 부르기 하나. 보냄 "토큰\n요청 JSON\n" → 받음 "result JSON\n".
// 굽기: node tools/build-llm-bridge.cjs (.NET Framework 4 csc — C# 5 문법까지)
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace WeatherCGLlm
{
    static class Bridge
    {
        const int CONNECT_MS = 2500;
        const string OFF = "날씨 CG 앱이 꺼져 있거나 AI 연결이 꺼져 있어요. 사용자에게 이렇게 부탁하세요: 날씨 CG 앱을 켜고 오른쪽 위 설정(렌치) → 'AI 연결'을 켜 주세요. 그다음 다시 부르면 됩니다(Codex 를 다시 켤 필요는 없어요).";
        static readonly UTF8Encoding U8 = new UTF8Encoding(false);
        static readonly object OutLock = new object();
        static Stream _out;
        static string _dir;
        static int _busy;

        static JavaScriptSerializer Js()
        {
            JavaScriptSerializer j = new JavaScriptSerializer();
            j.MaxJsonLength = int.MaxValue; j.RecursionLimit = 200;
            return j;
        }

        static int Main(string[] args)
        {
            _dir = AppDomain.CurrentDomain.BaseDirectory;
            _out = Console.OpenStandardOutput();
            StreamReader rd = new StreamReader(Console.OpenStandardInput(), U8, false, 65536);
            string line;
            while ((line = rd.ReadLine()) != null)
            {
                if (line.Trim().Length == 0) continue;
                try { Handle(line); }
                catch (Exception e) { Log(e.Message); }
            }
            // 입력이 닫힘 = Codex 가 끝냄. 아직 답 못 한 부르기는 잠깐만 기다린다
            for (int i = 0; i < 30 && Thread.VolatileRead(ref _busy) > 0; i++) Thread.Sleep(100);
            return 0;
        }

        static void Handle(string line)
        {
            Dictionary<string, object> m;
            try { m = Js().DeserializeObject(line) as Dictionary<string, object>; }
            catch (Exception) { Send("{\"jsonrpc\":\"2.0\",\"id\":null,\"error\":{\"code\":-32700,\"message\":\"Parse error\"}}"); return; }
            if (m == null) return;
            object mo, id;
            string method = m.TryGetValue("method", out mo) ? mo as string : null;
            if (method == null || !m.TryGetValue("id", out id) || id == null) return;   // 알림(notifications/*)과 답은 받기만 한다
            string ids = Js().Serialize(id);
            switch (method)
            {
                case "initialize": Result(ids, InitJson(m)); return;
                case "ping": Result(ids, "{}"); return;
                case "tools/list": Result(ids, "{\"tools\":" + ReadPart("mcp-tools.json", "[]") + "}"); return;
                case "tools/call":
                    Interlocked.Increment(ref _busy);
                    Thread t = new Thread(delegate()
                    {
                        try { Result(ids, Forward(line)); }
                        catch (Exception e) { Log(e.Message); }
                        finally { Interlocked.Decrement(ref _busy); }
                    });
                    t.IsBackground = true; t.Start();
                    return;
                default: Send("{\"jsonrpc\":\"2.0\",\"id\":" + ids + ",\"error\":{\"code\":-32601,\"message\":\"Method not found\"}}"); return;
            }
        }

        static string InitJson(Dictionary<string, object> m)
        {
            string pv = "2025-06-18";
            object po, vo;
            if (m.TryGetValue("params", out po) && po is Dictionary<string, object> && ((Dictionary<string, object>)po).TryGetValue("protocolVersion", out vo) && vo is string)
            {
                string v = (string)vo;
                if (System.Text.RegularExpressions.Regex.IsMatch(v, "^\\d{4}-\\d{2}-\\d{2}$")) pv = v;
            }
            return ReadPart("mcp-init.json", "{\"protocolVersion\":\"@PV@\",\"capabilities\":{\"tools\":{}},\"serverInfo\":{\"name\":\"weathercg\",\"version\":\"0\"}}").Replace("@PV@", pv);
        }

        // 같은 폴더의 JSON 한 덩이(줄바꿈 없이) — 못 읽으면 대신할 글
        static string ReadPart(string name, string fallback)
        {
            try
            {
                string s = File.ReadAllText(Path.Combine(_dir, name), U8).Trim();
                if (s.Length > 0) return s.Replace("\r", "").Replace("\n", "");
            }
            catch (Exception) { }
            return fallback;
        }

        // 앱에 넘기고 답(result JSON)을 받는다. 앱이 없으면 안내 글
        static string Forward(string request)
        {
            string pipe = null, token = null;
            try
            {
                Dictionary<string, object> k = Js().DeserializeObject(File.ReadAllText(Path.Combine(_dir, "link.json"), U8)) as Dictionary<string, object>;
                object v;
                if (k != null && k.TryGetValue("pipe", out v)) pipe = v as string;
                if (k != null && k.TryGetValue("token", out v)) token = v as string;
            }
            catch (Exception) { }
            if (string.IsNullOrEmpty(pipe) || string.IsNullOrEmpty(token)) return Fail(OFF);
            try
            {
                using (NamedPipeClientStream c = new NamedPipeClientStream(".", pipe, PipeDirection.InOut, PipeOptions.None))
                {
                    try { c.Connect(CONNECT_MS); }
                    catch (Exception) { return Fail(OFF); }
                    byte[] b = U8.GetBytes(token + "\n" + request.Replace("\r", " ").Replace("\n", " ") + "\n");
                    c.Write(b, 0, b.Length); c.Flush();
                    string r = new StreamReader(c, U8, false, 65536).ReadLine();
                    if (!string.IsNullOrEmpty(r)) return r;
                }
            }
            catch (Exception e) { return Fail("날씨 CG 앱과 연결이 끊겼어요(" + e.Message + "). get_status 로 상태를 다시 확인하세요."); }
            return Fail("날씨 CG 앱이 답하지 않고 끊었어요. get_status 로 상태를 다시 확인하세요.");
        }

        static string Fail(string text)
        {
            return "{\"content\":[{\"type\":\"text\",\"text\":" + Js().Serialize(text) + "}],\"isError\":true}";
        }
        static void Result(string id, string result) { Send("{\"jsonrpc\":\"2.0\",\"id\":" + id + ",\"result\":" + result + "}"); }
        static void Send(string json)
        {
            byte[] b = U8.GetBytes(json + "\n");
            lock (OutLock) { _out.Write(b, 0, b.Length); _out.Flush(); }
        }
        static void Log(string s) { try { Console.Error.WriteLine("[weathercg] " + s); } catch (Exception) { } }
    }
}
