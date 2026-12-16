const fs = require('fs');
const { pipeline, Transform } = require('stream');

const GROUP = '478';
const INPUT = 'input.txt';
const MISSING = 'missing.txt';
const OUT_PIPE = 'output-pipe.txt';
const OUT_PIPE_ERROR = 'output-pipe-error.txt';
const OUT_PIPELINE = 'output-pipeline.txt';
const OUT_PIPELINE_ERROR = 'output-pipeline-error.txt';
const OUT_CHAIN = 'output-chain.txt';

function ensureInput() {
    if (fs.existsSync(INPUT)) return;
    const lines = [];
    for (let i = 1; i <= 20; i++) {
        lines.push(`Строка ${i}: данные лабораторной работы №21, группа ${GROUP}`);
    }
    fs.writeFileSync(INPUT, lines.join('\n') + '\n', 'utf8');
}

const title = (text) => console.log(`\n${text}`);
const sizeOf = (file) => fs.statSync(file).size;
const sameContent = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const closed = (stream) => new Promise((resolve, reject) => {
    stream.once('close', resolve);
    stream.once('error', reject);
});

function showHead(file, count = 3) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    console.log(`Содержимое ${file} (${sizeOf(file)} байт, первые ${count} строки):`);
    lines.slice(0, count).forEach((line) => console.log(`  ${line}`));
}

function copyWithPipeline(from, to) {
    return new Promise((resolve) => {
        const source = fs.createReadStream(from);
        const target = fs.createWriteStream(to);
        pipeline(source, target, (err) => resolve({ err, source, target }));
    });
}

class UpperCaseTransform extends Transform {
    _transform(chunk, encoding, callback) {
        callback(null, chunk.toString().toUpperCase());
    }
}

class ReverseLinesTransform extends Transform {
    _transform(chunk, encoding, callback) {
        const reversed = chunk
            .toString()
            .split('\n')
            .map((line) => Array.from(line).reverse().join(''))
            .join('\n');
        callback(null, reversed);
    }
}

async function demoPipe() {
    title('Демонстрация pipe()');
    console.log(`Чтение: ${INPUT}`);
    console.log(`Запись: ${OUT_PIPE}`);
    const source = fs.createReadStream(INPUT);
    const target = fs.createWriteStream(OUT_PIPE);
    source.pipe(target);
    await closed(target);
    console.log('✔ Копирование завершено');
    console.log(`Размер: ${sizeOf(OUT_PIPE)} байт`);
    console.log(`Содержимое совпадает с ${INPUT}: ${sameContent(INPUT, OUT_PIPE) ? 'да' : 'нет'}`);
}

async function demoPipeError() {
    title('Демонстрация pipe() с ошибкой');
    console.log(`Чтение: ${MISSING}`);
    const source = fs.createReadStream(MISSING);
    const target = fs.createWriteStream(OUT_PIPE_ERROR);
    source.pipe(target);
    const err = await new Promise((resolve) => source.once('error', resolve));
    console.log(`✖ Ошибка: ${err.message}`);
    await wait(200);
    console.log(`Источник уничтожен: ${source.destroyed ? 'да' : 'нет'}`);
    console.log(`Целевой поток уничтожен: ${target.destroyed ? 'да' : 'нет'}`);
    console.log(`Целевой поток завершён (end): ${target.writableEnded ? 'да' : 'нет'}`);
    if (!target.destroyed && !target.writableEnded) {
        console.log('⚠ Внимание: pipe() не закрыл целевой поток!');
        console.log('⚠ Возможна утечка памяти и файловых дескрипторов.');
    } else {
        console.log('pipe() закрыл целевой поток');
    }
    target.destroy();
    await closed(target);
    console.log('Целевой поток закрыт вручную через destroy()');
}

async function demoPipeline() {
    title('Демонстрация pipeline()');
    console.log(`Чтение: ${INPUT}`);
    console.log(`Запись: ${OUT_PIPELINE}`);
    const { err } = await copyWithPipeline(INPUT, OUT_PIPELINE);
    if (err) {
        console.log(`✖ Ошибка: ${err.message}`);
        return;
    }
    console.log('✔ Копирование завершено');
    console.log(`Размер: ${sizeOf(OUT_PIPELINE)} байт`);
    console.log(`Содержимое совпадает с ${INPUT}: ${sameContent(INPUT, OUT_PIPELINE) ? 'да' : 'нет'}`);
}

async function demoPipelineError() {
    title('Демонстрация pipeline() с ошибкой');
    console.log(`Чтение: ${MISSING}`);
    const { err, source, target } = await copyWithPipeline(MISSING, OUT_PIPELINE_ERROR);
    console.log(`✖ Ошибка: ${err.message}`);
    await wait(200);
    console.log(`Источник уничтожен: ${source.destroyed ? 'да' : 'нет'}`);
    console.log(`Целевой поток уничтожен: ${target.destroyed ? 'да' : 'нет'}`);
    if (source.destroyed && target.destroyed) {
        console.log('✔ Все потоки автоматически закрыты');
        console.log('✔ Утечек нет');
    } else {
        console.log('⚠ Часть потоков осталась открытой');
    }
}

async function demoChain() {
    title('Цепочка потоков');
    console.log(`${INPUT} → uppercase → reverse → ${OUT_CHAIN}`);
    const target = fs.createWriteStream(OUT_CHAIN);
    fs.createReadStream(INPUT)
        .pipe(new UpperCaseTransform())
        .pipe(new ReverseLinesTransform())
        .pipe(target);
    await closed(target);
    console.log('✔ Обработка завершена');
}

function showOutputs() {
    title('Содержимое выходных файлов');
    showHead(OUT_PIPE);
    showHead(OUT_PIPELINE);
    showHead(OUT_CHAIN);
}

async function main() {
    ensureInput();
    await demoPipe();
    await demoPipeError();
    await demoPipeline();
    await demoPipelineError();
    await demoChain();
    showOutputs();
}

main().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exitCode = 1;
});
